/**
 * Speaks lines one after another and says, frame by frame, what the mouth should be doing.
 * It knows nothing about drawing: the renderer calls `update` and takes the viseme weights.
 */
import type { LineCatalog, VoiceLine } from './catalog';
import { Emitter } from './emitter';
import { sampleTimeline, strongestViseme, type TimelineWord } from './timeline';
import type { VisemeId, VisemeWeights } from './visemes';
import type { Playback, SpeechRequest, Voice } from './voices/Voice';

/** A catalog line ID, or free text. */
export type SpeechInput = string | { text: string; lang?: string };

export interface SpeakOptions {
  /** Cut off whatever is being said and drop the queue, instead of waiting for its turn. */
  interrupt?: boolean;
}

export type SpeechOutcome = 'finished' | 'stopped' | 'error';

export interface Utterance {
  /** Counts up with every `speak` call. */
  id: number;
  text: string;
  lineId?: string;
}

export interface SpeechEvents {
  start: Utterance;
  viseme: { utterance: Utterance; viseme: VisemeId; weights: VisemeWeights };
  word: { utterance: Utterance; word: string; charIndex: number; charLength: number };
  end: Utterance & { outcome: SpeechOutcome };
  error: { utterance: Utterance; error: Error };
}

export interface SpeechPlayerOptions {
  catalog: LineCatalog;
  /** Chooses the voice for a request, e.g. recorded audio for lines that have it. */
  voiceFor: (request: SpeechRequest) => Voice;
  /** The mouth is drawn on springs, so it is steered slightly ahead of the sound (seconds). */
  lead?: number;
}

interface Job {
  utterance: Utterance;
  request: SpeechRequest;
  resolve: (outcome: SpeechOutcome) => void;
  playback?: Playback;
  started: boolean;
  done: boolean;
  viseme: VisemeId;
  word: TimelineWord | null;
}

const REST: VisemeWeights = { rest: 1 };
export const DEFAULT_LEAD = 0.05;

export class SpeechPlayer {
  private readonly events = new Emitter<SpeechEvents>();
  private readonly queue: Job[] = [];
  private current: Job | null = null;
  private count = 0;

  constructor(private readonly options: SpeechPlayerOptions) {}

  on<K extends keyof SpeechEvents>(type: K, listener: (payload: SpeechEvents[K]) => void): () => void {
    return this.events.on(type, listener);
  }

  get speaking(): boolean {
    return this.current !== null;
  }

  /** Resolves when this utterance is over, however it ends. Failures also fire `error`. */
  speak(input: SpeechInput, options: SpeakOptions = {}): Promise<SpeechOutcome> {
    const id = ++this.count;
    let line: VoiceLine | undefined;
    if (typeof input === 'string') {
      line = this.options.catalog.get(input);
      if (!line) {
        const utterance = { id, text: '', lineId: input };
        const error = new Error(`There is no line "${input}" in the catalog`);
        this.events.emit('error', { utterance, error });
        return Promise.resolve('error');
      }
    }
    const text = line ? line.text : (input as { text: string }).text;
    const lang = line?.lang ?? (typeof input === 'string' ? undefined : input.lang) ?? 'en';
    if (!text.trim()) return Promise.resolve('finished');
    if (options.interrupt) this.stop();

    return new Promise((resolve) => {
      this.queue.push({
        utterance: { id, text, ...(line && { lineId: line.id }) },
        request: { text, lang, ...(line && { line }) },
        resolve,
        started: false,
        done: false,
        viseme: 'rest',
        word: null,
      });
      this.advance();
    });
  }

  /** Silences the current utterance and drops everything queued. */
  stop(): void {
    const waiting = this.queue.splice(0);
    const job = this.current;
    if (job) {
      job.playback?.stop();
      this.finish(job, 'stopped');
    }
    for (const queued of waiting) queued.resolve('stopped');
  }

  /** Call once per frame with a monotonic time in seconds. Returns the mouth to aim for. */
  update(now: number): VisemeWeights {
    const job = this.current;
    const position = job?.playback?.position(now);
    if (!job || job.done || !position) {
      if (job && !job.done) this.show(job, REST);
      return { ...REST };
    }
    const { timeline, time } = position;
    const weights = sampleTimeline(timeline, time + (this.options.lead ?? DEFAULT_LEAD));
    this.show(job, weights);

    let word: TimelineWord | null = null;
    for (const candidate of timeline.words) {
      if (candidate.start > time + 1e-3) break;
      word = candidate;
    }
    if (word && word.charIndex > (job.word?.charIndex ?? -1)) {
      job.word = word;
      this.events.emit('word', {
        utterance: job.utterance,
        word: word.text,
        charIndex: word.charIndex,
        charLength: word.charLength,
      });
    }
    return weights;
  }

  destroy(): void {
    this.stop();
    this.events.clear();
  }

  private show(job: Job, weights: VisemeWeights): void {
    const viseme = strongestViseme(weights);
    if (viseme === job.viseme) return;
    job.viseme = viseme;
    this.events.emit('viseme', { utterance: job.utterance, viseme, weights });
  }

  private advance(): void {
    if (this.current) return;
    const job = this.queue.shift();
    if (!job) return;
    this.current = job;
    const fail = (error: Error) => {
      if (job.done) return;
      this.events.emit('error', { utterance: job.utterance, error });
      this.finish(job, 'error');
    };
    try {
      job.playback = this.options.voiceFor(job.request).speak(job.request, {
        start: () => {
          if (job.done || job.started) return;
          job.started = true;
          this.events.emit('start', job.utterance);
        },
        end: () => this.finish(job, 'finished'),
        error: fail,
      });
    } catch (error) {
      fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  private finish(job: Job, outcome: SpeechOutcome): void {
    if (job.done) return;
    job.done = true;
    if (this.current === job) this.current = null;
    // The mouth closes the moment the sound is gone.
    this.show(job, REST);
    if (job.started) this.events.emit('end', { ...job.utterance, outcome });
    job.resolve(outcome);
    this.advance();
  }
}
