/**
 * Placeholder voice (SPEECH-7): the browser's own speechSynthesis. It gives no phoneme timing, so
 * the mouth follows an estimate from the text and is put back in step at every word-boundary event.
 * Voices without those events run on the estimate alone, whose speed is learnt from how long
 * earlier utterances really took.
 */
import { textToVisemes } from '../textToVisemes';
import type { Timeline } from '../timeline';
import type { Playback, SpeechRequest, TimelineEstimator, Voice, VoiceEvents } from './Voice';

/** The part of `window.speechSynthesis` that is needed. */
export type SynthLike = Pick<
  SpeechSynthesis,
  'speak' | 'cancel' | 'resume' | 'getVoices' | 'speaking' | 'pending'
>;

export interface WebSpeechVoiceOptions {
  /** `voiceURI` or name of a voice from `speechSynthesis.getVoices()`. Default: fits the language. */
  voice?: string;
  /** 0.1 … 10, default 1. */
  rate?: number;
  pitch?: number;
  volume?: number;
  estimate?: TimelineEstimator;
  synth?: SynthLike;
  createUtterance?: (text: string) => SpeechSynthesisUtterance;
  /** Monotonic time in seconds. */
  clock?: () => number;
}

export const WEB_SPEECH_TIMING = {
  /** The browser must start talking within this long. */
  startTimeout: 8,
  /** Until a word is reported, the playhead stays this far short of it … */
  holdBack: 0.08,
  /** … waiting longer than this for a late word, the mouth closes … */
  restAfter: 0.35,
  /** … and after this long the missing boundary event is given up on. */
  giveUpAfter: 1,
  /** An engine that has gone quiet without saying so is taken to be finished. */
  silentEnd: 1.5,
  /** Utterances are kept short: some browsers stop long ones half way. */
  chunkLength: 180,
} as const;

/** Splits at sentence ends (else commas, else spaces) into pieces the engine can handle. */
export function splitText(text: string, limit = WEB_SPEECH_TIMING.chunkLength): Array<{ text: string; offset: number }> {
  const pieces: Array<{ text: string; offset: number }> = [];
  let offset = 0;
  const push = (end: number) => {
    const piece = text.slice(offset, end);
    if (/\S/.test(piece)) pieces.push({ text: piece, offset });
    offset = end;
  };
  while (text.length - offset > limit) {
    const window = text.slice(offset, offset + limit);
    const cut = [/[.!?…]\s|\n/g, /[,;:]\s/g, /\s/g]
      .map((pattern) => [...window.matchAll(pattern)].pop())
      .find((match) => match !== undefined);
    push(offset + (cut ? cut.index + cut[0].length : limit));
  }
  push(text.length);
  return pieces;
}

/** The chosen voice, or the best one for the language. Voices on this computer come first. */
export function pickVoice(
  voices: readonly SpeechSynthesisVoice[],
  lang: string,
  wanted?: string,
): SpeechSynthesisVoice | null {
  if (wanted) return voices.find((v) => v.voiceURI === wanted || v.name === wanted) ?? null;
  const tag = (value: string) => value.replace('_', '-').toLowerCase();
  const target = tag(lang);
  const score = (v: SpeechSynthesisVoice) =>
    (v.localService ? 8 : 0) +
    (tag(v.lang) === target ? 4 : 0) +
    (v.default ? 2 : 0) +
    (/^en-(us|gb)$/.test(tag(v.lang)) ? 1 : 0);
  const fitting = voices.filter((v) => tag(v.lang).split('-')[0] === target.split('-')[0]);
  return fitting.sort((a, b) => score(b) - score(a))[0] ?? null;
}

const now = (): number => performance.now() / 1000;

export class WebSpeechVoice implements Voice {
  /** Learnt per voice: seconds of estimate per second of real speech. */
  private readonly speeds = new Map<string, number>();

  constructor(private readonly options: WebSpeechVoiceOptions = {}) {}

  static isSupported(): boolean {
    return typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
  }

  speak(request: SpeechRequest, events: VoiceEvents): Playback {
    const {
      estimate = textToVisemes,
      synth = speechSynthesis,
      createUtterance = (text: string) => new SpeechSynthesisUtterance(text),
      clock = now,
      rate = 1,
    } = this.options;
    const limits = WEB_SPEECH_TIMING;
    const voice = pickVoice(synth.getVoices(), request.lang, this.options.voice);
    const key = `${voice?.voiceURI ?? request.lang}|${rate}`;
    const learn = (measured: number, share: number) => {
      const old = this.speeds.get(key) ?? rate;
      const next = old + (measured - old) * share;
      this.speeds.set(key, Math.min(rate * 1.7, Math.max(rate * 0.6, next)));
    };
    const speed = () => this.speeds.get(key) ?? rate;

    const chunks = splitText(request.text);
    let over = false;
    let announced = false;

    /** The utterance being spoken. Holding it also keeps the browser from discarding it. */
    interface Chunk {
      index: number;
      utterance: SpeechSynthesisUtterance;
      timeline: Timeline;
      askedAt: number | null;
      startedAt: number | null;
      /** The playhead: timeline time `time` was at clock time `at`. */
      time: number;
      at: number;
      /** Index of the last word a boundary event reported, or −1. */
      word: number;
      boundary: { time: number; at: number } | null;
      /** Wait for the next boundary event before moving past the next word. */
      waiting: boolean;
      quietSince: number | null;
    }
    let current: Chunk | null = null;

    const fail = (message: string) => {
      if (over) return;
      over = true;
      current = null;
      synth.cancel();
      events.error(new Error(message));
    };
    const finish = () => {
      if (over) return;
      over = true;
      current = null;
      events.end();
    };

    const begin = (chunk: Chunk) => {
      if (chunk.startedAt !== null) return;
      chunk.startedAt = chunk.at = clock();
      chunk.time = 0;
      if (!announced) {
        announced = true;
        events.start();
      }
    };

    const completed = (chunk: Chunk) => {
      if (over || chunk !== current) return;
      // Without boundaries, the total length is all there is to learn the voice's speed from.
      if (chunk.word < 0 && chunk.startedAt !== null) {
        const took = clock() - chunk.startedAt;
        if (took > 1) learn(chunk.timeline.duration / (took - 0.25), 0.6);
      }
      say(chunk.index + 1);
    };

    const say = (index: number) => {
      const piece = chunks[index];
      if (!piece) return finish();
      const estimated = estimate(piece.text, request.lang);
      const timeline: Timeline = {
        ...estimated,
        words: estimated.words.map((w) => ({ ...w, charIndex: w.charIndex + piece.offset })),
      };
      const utterance = createUtterance(piece.text);
      utterance.lang = voice?.lang ?? request.lang;
      if (voice) utterance.voice = voice;
      utterance.rate = rate;
      utterance.pitch = this.options.pitch ?? 1;
      utterance.volume = this.options.volume ?? 1;
      const chunk: Chunk = {
        index,
        utterance,
        timeline,
        askedAt: null,
        startedAt: null,
        time: 0,
        at: 0,
        word: -1,
        boundary: null,
        waiting: false,
        quietSince: null,
      };
      current = chunk;

      utterance.onstart = () => {
        if (!over && chunk === current) begin(chunk);
      };
      utterance.onboundary = (event) => {
        if (over || chunk !== current || (event.name && event.name !== 'word')) return;
        begin(chunk);
        const { words } = timeline;
        const position = piece.offset + event.charIndex;
        let found = -1;
        while (found + 1 < words.length && words[found + 1].charIndex <= position) found++;
        const hit = words[found];
        if (hit && position >= hit.charIndex + hit.charLength && found + 1 < words.length) found++;
        if (found < 0 || found <= chunk.word) return;
        const at = clock();
        const time = words[found].start;
        // The length of a pause says nothing about how fast the voice talks.
        const paused = found > 0 && time > words[found - 1].end + 1e-3;
        if (!paused && chunk.boundary && at - chunk.boundary.at > 0.15) {
          learn((time - chunk.boundary.time) / (at - chunk.boundary.at), 0.25);
        }
        chunk.word = found;
        chunk.boundary = { time, at };
        chunk.time = time;
        chunk.at = at;
        chunk.waiting = true;
      };
      utterance.onend = () => completed(chunk);
      utterance.onerror = (event) => {
        if (over || chunk !== current) return;
        // Something else on the page cancelled speech.
        if (event.error === 'canceled' || event.error === 'interrupted') return finish();
        fail(`The browser voice failed (${event.error})`);
      };

      synth.resume();
      synth.speak(utterance);
    };

    const position = (): { timeline: Timeline; time: number } | null => {
      const chunk = current;
      if (over || !chunk) return null;
      const at = clock();
      chunk.askedAt ??= at;
      if (chunk.startedAt === null) {
        if (at - chunk.askedAt > limits.startTimeout) {
          fail('The browser did not start speaking. Is a speech voice installed?');
        }
        return null;
      }

      if (synth.speaking || synth.pending) chunk.quietSince = null;
      else chunk.quietSince ??= at;
      const ranOver = at - chunk.startedAt > (chunk.timeline.duration / speed()) * 3 + 8;
      if (ranOver || (chunk.quietSince !== null && at - chunk.quietSince > limits.silentEnd)) {
        if (ranOver) synth.cancel();
        completed(chunk);
        return null;
      }

      let time = chunk.time + (at - chunk.at) * speed();
      const next = chunk.waiting ? chunk.timeline.words[chunk.word + 1] : undefined;
      if (next) {
        const hold = Math.max(chunk.timeline.words[chunk.word].start, next.start - limits.holdBack);
        const waited = (time - next.start) / speed();
        if (waited > limits.giveUpAfter) {
          chunk.waiting = false;
          chunk.time = time = next.start;
          chunk.at = at;
        } else if (waited > limits.restAfter) {
          return null;
        } else {
          time = Math.min(time, hold);
        }
      }
      return { timeline: chunk.timeline, time };
    };

    say(0);

    return {
      position,
      stop: () => {
        if (over) return;
        over = true;
        current = null;
        synth.cancel();
      },
    };
  }
}
