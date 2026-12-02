import { describe, expect, it } from 'vitest';
import { timelineFromVisemes, type Timeline } from '../src/speech/timeline';
import {
  pickVoice,
  splitText,
  WEB_SPEECH_TIMING,
  WebSpeechVoice,
  type SynthLike,
  type WebSpeechVoiceOptions,
} from '../src/speech/voices/WebSpeechVoice';
import type { VoiceEvents } from '../src/speech/voices/Voice';

/** Every word of the text takes one second. */
function secondPerWord(text: string): Timeline {
  const found = [...text.matchAll(/\w+/g)];
  const timeline = timelineFromVisemes(found.map((_, i) => ({ viseme: 'AI', start: i, end: i + 1 })));
  timeline.words = found.map((m, i) => ({
    text: m[0],
    charIndex: m.index,
    charLength: m[0].length,
    start: i,
    end: i + 1,
  }));
  return timeline;
}

const voice = (name: string, lang: string, localService = true, isDefault = false) =>
  ({ name, voiceURI: name, lang, localService, default: isDefault }) as SpeechSynthesisVoice;

function rig(options: WebSpeechVoiceOptions = {}) {
  const spoken: SpeechSynthesisUtterance[] = [];
  const state = { time: 100, cancelled: 0 };
  const synth: SynthLike & { speaking: boolean; pending: boolean } = {
    speaking: true,
    pending: false,
    speak: (u) => void spoken.push(u),
    cancel: () => void state.cancelled++,
    resume: () => {},
    getVoices: () => [voice('Frank', 'nl-BE', true, true), voice('Zira', 'en-US')],
  };
  const log: string[] = [];
  const events: VoiceEvents = {
    start: () => log.push('start'),
    end: () => log.push('end'),
    error: (e) => log.push(`error: ${e.message}`),
  };
  const web = new WebSpeechVoice({
    synth,
    createUtterance: (text) => ({ text }) as SpeechSynthesisUtterance,
    clock: () => state.time,
    estimate: secondPerWord,
    ...options,
  });
  const fire = (name: 'onstart' | 'onend' | 'onboundary' | 'onerror', data: object = {}, i = spoken.length - 1) =>
    (spoken[i][name] as (event: unknown) => void)(data);
  const boundary = (charIndex: number) => fire('onboundary', { name: 'word', charIndex });
  return { web, synth, spoken, state, log, events, fire, boundary };
}

const request = (text: string) => ({ text, lang: 'en' });

describe('WebSpeechVoice', () => {
  it('speaks with a voice that fits the language and follows the clock', () => {
    const r = rig();
    const playback = r.web.speak(request('one two three'), r.events);
    expect(r.spoken[0].voice?.name).toBe('Zira');
    expect(r.spoken[0].lang).toBe('en-US');
    expect(playback.position(0)).toBeNull();
    r.fire('onstart');
    r.state.time += 1.5;
    expect(playback.position(0)?.time).toBeCloseTo(1.5);
    r.fire('onend');
    expect(r.log).toEqual(['start', 'end']);
    expect(playback.position(0)).toBeNull();
  });

  it('jumps to the word the engine reports, ahead or behind', () => {
    const r = rig();
    const playback = r.web.speak(request('one two three four'), r.events);
    r.fire('onstart');
    r.boundary(0);
    r.state.time += 0.4; // the voice is faster than the estimate
    r.boundary(4);
    expect(playback.position(0)!.time).toBeCloseTo(1);
    r.state.time += 0.1;
    expect(playback.position(0)!.time).toBeGreaterThan(1);
    r.state.time += 2; // and then much slower
    r.boundary(8);
    expect(playback.position(0)!.time).toBeCloseTo(2);
  });

  it('waits for a late word, closing the mouth, and goes on if it never comes', () => {
    const r = rig();
    const playback = r.web.speak(request('one two three'), r.events);
    r.fire('onstart');
    r.boundary(0);
    r.state.time += 1.2;
    // Short of the next word, with room for the player to look ahead.
    expect(playback.position(0)!.time).toBeCloseTo(1 - WEB_SPEECH_TIMING.holdBack);
    r.state.time += WEB_SPEECH_TIMING.restAfter;
    expect(playback.position(0)).toBeNull();
    r.state.time += WEB_SPEECH_TIMING.giveUpAfter;
    expect(playback.position(0)!.time).toBeCloseTo(1);
    r.state.time += 0.5;
    expect(playback.position(0)!.time).toBeCloseTo(1.5);
  });

  it('learns the speed of a voice without boundary events', () => {
    const r = rig();
    const first = r.web.speak(request('one two three'), r.events);
    r.fire('onstart');
    r.state.time += 6.25; // twice as long as estimated
    r.fire('onend');
    expect(first.position(0)).toBeNull();
    const second = r.web.speak(request('one two three'), r.events);
    r.fire('onstart');
    r.state.time += 1;
    expect(second.position(0)!.time).toBeLessThan(0.8);
  });

  it('applies the speaking rate', () => {
    const r = rig({ rate: 1.5 });
    const playback = r.web.speak(request('one two three'), r.events);
    expect(r.spoken[0].rate).toBe(1.5);
    r.fire('onstart');
    r.state.time += 1;
    expect(playback.position(0)!.time).toBeCloseTo(1.5);
  });

  it('speaks long text sentence by sentence, keeping word positions in the whole text', () => {
    const r = rig();
    const text = `${'alpha '.repeat(25)}end. ${'omega '.repeat(10)}done.`;
    const playback = r.web.speak(request(text), r.events);
    r.fire('onstart');
    r.fire('onend');
    expect(r.spoken).toHaveLength(2);
    expect(playback.position(0)).toBeNull();
    r.fire('onstart');
    const second = playback.position(0)!.timeline;
    expect(text.slice(second.words[0].charIndex)).toMatch(/^omega/);
    r.fire('onend');
    expect(r.log).toEqual(['start', 'end']);
  });

  it('ignores a stopped utterance and cancels the engine', () => {
    const r = rig();
    const playback = r.web.speak(request('one'), r.events);
    playback.stop();
    r.fire('onstart');
    r.fire('onend');
    expect(r.state.cancelled).toBe(1);
    expect(r.log).toEqual([]);
  });

  it('reports a browser that never starts', () => {
    const r = rig();
    const playback = r.web.speak(request('one'), r.events);
    playback.position(0);
    r.state.time += WEB_SPEECH_TIMING.startTimeout + 0.1;
    playback.position(0);
    expect(r.log[0]).toContain('did not start');
  });

  it('ends when the engine falls silent without saying so', () => {
    const r = rig();
    const playback = r.web.speak(request('one two'), r.events);
    r.fire('onstart');
    r.synth.speaking = false;
    playback.position(0);
    r.state.time += WEB_SPEECH_TIMING.silentEnd + 0.1;
    playback.position(0);
    expect(r.log).toEqual(['start', 'end']);
  });

  it('reports engine errors, but treats an outside cancel as the end', () => {
    const broken = rig();
    broken.web.speak(request('one'), broken.events);
    broken.fire('onerror', { error: 'synthesis-failed' });
    expect(broken.log[0]).toContain('synthesis-failed');
    const cut = rig();
    cut.web.speak(request('one'), cut.events);
    cut.fire('onerror', { error: 'interrupted' });
    expect(cut.log).toEqual(['end']);
  });
});

describe('pickVoice', () => {
  const voices = [
    voice('Frank', 'nl-BE', true, true),
    voice('Online', 'en-US', false),
    voice('Hazel', 'en-GB'),
    voice('Heera', 'en_IN'),
  ];

  it('prefers a voice of the right language that runs on this computer', () => {
    expect(pickVoice(voices, 'en')?.name).toBe('Hazel');
    expect(pickVoice(voices, 'en-IN')?.name).toBe('Heera');
    expect(pickVoice(voices, 'nl')?.name).toBe('Frank');
    expect(pickVoice(voices, 'it')).toBeNull();
  });

  it('honours an explicit choice', () => {
    expect(pickVoice(voices, 'en', 'Online')?.name).toBe('Online');
    expect(pickVoice(voices, 'en', 'missing')).toBeNull();
  });
});

describe('splitText', () => {
  it('keeps short text whole', () => {
    expect(splitText('Hi there.')).toEqual([{ text: 'Hi there.', offset: 0 }]);
  });

  it('cuts at sentence ends and loses nothing', () => {
    const text = 'This is a sentence. '.repeat(30);
    const pieces = splitText(text);
    expect(pieces.length).toBeGreaterThan(2);
    for (const piece of pieces) {
      expect(piece.text.length).toBeLessThanOrEqual(WEB_SPEECH_TIMING.chunkLength);
      expect(piece.text.trimEnd().endsWith('.')).toBe(true);
      expect(text.slice(piece.offset, piece.offset + piece.text.length)).toBe(piece.text);
    }
    expect(pieces.map((p) => p.text).join('')).toBe(text);
  });

  it('still cuts text without any punctuation or spaces', () => {
    expect(splitText('x'.repeat(400)).map((p) => p.text.length)).toEqual([180, 180, 40]);
  });
});
