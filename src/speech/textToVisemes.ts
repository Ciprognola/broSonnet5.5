/**
 * Text → estimated mouth timeline, for any voice that does not report its own timing. Spelling is
 * turned into sounds by the rules of a language (lang/), every sound gets a typical duration,
 * punctuation becomes pauses.
 */
import { english } from './lang/en';
import type { LanguageRules } from './lang/language';
import type { Timeline, TimelineSegment } from './timeline';
import { phonemeToVisemes, type Phoneme, type VisemeWeights } from './visemes';

/** Add NL, FR or IT here once D6 is decided. Unknown languages are read with the English rules. */
const LANGUAGES: Readonly<Record<string, LanguageRules>> = { en: english };

const DIPHTHONGS: ReadonlySet<Phoneme> = new Set(['AW', 'AY', 'EY', 'OW', 'OY']);
const VOWELS: ReadonlySet<Phoneme> = new Set([
  'AA', 'AE', 'AH', 'AO', 'AX', 'EH', 'ER', 'IH', 'IY', 'UH', 'UW', ...DIPHTHONGS,
]);

/** Typical length of each sound in seconds, at a normal speaking rate. */
export function phonemeDuration(phoneme: Phoneme): number {
  if (phoneme === 'AX') return 0.055;
  if (phoneme === 'IH' || phoneme === 'AH' || phoneme === 'UH') return 0.085;
  if (DIPHTHONGS.has(phoneme)) return 0.16;
  if (VOWELS.has(phoneme)) return 0.11;
  // The lips need this long to be seen closing.
  if (phoneme === 'M' || phoneme === 'B' || phoneme === 'P') return 0.08;
  if (['F', 'S', 'SH', 'TH', 'CH', 'JH'].includes(phoneme)) return 0.09;
  if (['V', 'Z', 'ZH', 'DH'].includes(phoneme)) return 0.065;
  if (['L', 'R', 'W', 'Y', 'HH', 'D'].includes(phoneme)) return 0.055;
  return 0.065;
}

export const PAUSES = { clause: 0.2, sentence: 0.36 } as const;
/** The last vowel before a pause is drawn out. */
const FINAL_LENGTHENING = 1.35;

const TOKEN =
  /(?<number>\d+(?:[.,:]\d+)*)|(?<word>[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*)|(?<sentence>[.!?…]+(?=\s|$|["”')\]])|\n+)|(?<clause>[,;:()[\]—–]|\s-\s)|(?<symbol>[%&@+=])/gu;

interface SpokenWord {
  text: string;
  charIndex: number;
  phonemes: Phoneme[];
  /** Silence after the word, seconds. */
  pause: number;
}

function readWords(text: string, rules: LanguageRules): SpokenWord[] {
  const shouted = !/\p{Ll}/u.test(text);
  const words: SpokenWord[] = [];
  for (const match of text.matchAll(TOKEN)) {
    const { sentence, clause } = match.groups!;
    const previous = words[words.length - 1];
    if (sentence || clause) {
      const pause = sentence ? PAUSES.sentence : PAUSES.clause;
      if (previous) previous.pause = Math.max(previous.pause, pause);
      continue;
    }
    const phonemes = rules.pronounce(match[0], { shouted });
    if (phonemes.length) words.push({ text: match[0], charIndex: match.index, phonemes, pause: 0 });
  }
  return words;
}

export interface TextToVisemesOptions {
  /** Speaking speed; 2 is twice as fast. Pauses scale too. */
  rate?: number;
}

export function textToVisemes(text: string, lang = 'en', options: TextToVisemesOptions = {}): Timeline {
  const rules = LANGUAGES[lang.slice(0, 2).toLowerCase()] ?? english;
  const rate = options.rate && options.rate > 0 ? options.rate : 1;
  const words = readWords(text, rules);
  const timeline: Timeline = { segments: [], words: [], duration: 0 };
  let time = 0;

  const add = (weights: VisemeWeights, seconds: number) => {
    const start = time;
    time += seconds / rate;
    const last: TimelineSegment | undefined = timeline.segments[timeline.segments.length - 1];
    // Two sounds with the same shape are one movement: "mb" is a single closure.
    if (last && JSON.stringify(last.weights) === JSON.stringify(weights)) last.end = time;
    else timeline.segments.push({ start, end: time, weights: { ...weights } });
  };

  words.forEach((word, index) => {
    const start = time;
    const atPause = word.pause > 0 || index === words.length - 1;
    let finalVowel = -1;
    if (atPause) word.phonemes.forEach((p, i) => VOWELS.has(p) && (finalVowel = i));

    word.phonemes.forEach((phoneme, i) => {
      const seconds = phonemeDuration(phoneme) * (i === finalVowel ? FINAL_LENGTHENING : 1);
      const shapes = phonemeToVisemes(phoneme);
      if (shapes.length === 1) add(shapes[0], seconds);
      else shapes.forEach((shape, k) => add(shape, seconds * (k === 0 ? 0.6 : 0.4)));
    });

    timeline.words.push({
      text: word.text,
      charIndex: word.charIndex,
      charLength: word.text.length,
      start,
      end: time,
    });
    if (word.pause && index < words.length - 1) add({ rest: 1 }, word.pause);
  });

  timeline.duration = time;
  return timeline;
}
