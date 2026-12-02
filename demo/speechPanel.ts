/** Text box, Speak and Stop, catalog lines, voice picker and the spoken-word caption. */
import {
  SilentVoice,
  textToVisemes,
  WebSpeechVoice,
  type BroSonnetFace,
  type Voice,
} from '../src/index';

const SILENT = 'silent';

export function setUpSpeechPanel(face: BroSonnetFace, status: HTMLElement): void {
  const form = document.querySelector<HTMLFormElement>('#speech')!;
  const text = document.querySelector<HTMLTextAreaElement>('#text')!;
  const speak = document.querySelector<HTMLButtonElement>('#speak')!;
  const stop = document.querySelector<HTMLButtonElement>('#stop')!;
  const lineSelect = document.querySelector<HTMLSelectElement>('#line')!;
  const voiceSelect = document.querySelector<HTMLSelectElement>('#voice')!;
  const caption = document.querySelector<HTMLElement>('#caption')!;

  const lines = new Map(face.lines().map((line) => [line.id, line]));
  for (const id of lines.keys()) lineSelect.add(new Option(id, id));
  lineSelect.addEventListener('change', () => {
    const line = lines.get(lineSelect.value);
    if (line) text.value = line.text;
  });
  text.addEventListener('input', () => (lineSelect.value = ''));

  // Voices are kept, so that the speed learnt for one survives switching away and back.
  const supported = WebSpeechVoice.isSupported();
  const voices = new Map<string, Voice>();
  const choose = (value: string) => {
    let voice = voices.get(value);
    if (!voice) {
      voice =
        value === SILENT
          ? new SilentVoice(textToVisemes)
          : new WebSpeechVoice(value ? { voice: value } : {});
      voices.set(value, voice);
    }
    face.setVoice(voice);
  };
  const listVoices = () => {
    const chosen = voiceSelect.value;
    const available = supported ? [...speechSynthesis.getVoices()] : [];
    const english = (v: SpeechSynthesisVoice) => Number(v.lang.toLowerCase().startsWith('en'));
    available.sort((a, b) => english(b) - english(a) || a.lang.localeCompare(b.lang));
    voiceSelect.replaceChildren(
      ...(supported ? [new Option('Automatic', '')] : []),
      ...available.map(
        (v) => new Option(`${v.name} (${v.lang}${v.localService ? '' : ', online'})`, v.voiceURI),
      ),
      new Option('No sound, mouth only', SILENT),
    );
    if ([...voiceSelect.options].some((o) => o.value === chosen)) voiceSelect.value = chosen;
    choose(voiceSelect.value);
  };
  listVoices();
  // Browsers fill the list some time after the page has loaded.
  if (supported) speechSynthesis.addEventListener('voiceschanged', listVoices);
  voiceSelect.addEventListener('change', () => choose(voiceSelect.value));

  let waiting = 0;
  const showState = (message = '') => {
    stop.disabled = waiting === 0;
    status.textContent = message || (waiting > 1 ? `${waiting - 1} waiting` : '');
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!text.value.trim()) return;
    const line = lines.get(lineSelect.value);
    waiting++;
    showState();
    let failure = '';
    const unsubscribe = face.on('error', ({ error }) => (failure ||= error.message));
    void face.speak(line?.text === text.value ? line.id : { text: text.value }).then(() => {
      unsubscribe();
      waiting--;
      showState(failure);
    });
  });
  text.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit(speak);
    }
  });
  stop.addEventListener('click', () => face.stop());
  window.addEventListener('keydown', (event) => event.key === 'Escape' && face.stop());
  // Browsers otherwise keep talking after a reload.
  window.addEventListener('pagehide', () => face.stop());

  face.on('start', (utterance) => (caption.textContent = utterance.text));
  face.on('word', ({ utterance, charIndex, charLength }) => {
    const mark = document.createElement('mark');
    mark.textContent = utterance.text.slice(charIndex, charIndex + charLength);
    caption.replaceChildren(
      utterance.text.slice(0, charIndex),
      mark,
      utterance.text.slice(charIndex + charLength),
    );
  });
  face.on('end', () => (caption.textContent = ''));

  speak.disabled = false;
}
