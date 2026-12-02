/** Plays a recorded line and keeps the mouth on the audio clock. */
import { stretchTimeline, timelineFromVisemes, type Timeline } from '../timeline';
import type { Playback, SpeechRequest, TimelineEstimator, Voice, VoiceEvents } from './Voice';

/** The part of HTMLAudioElement that is needed. */
export interface AudioLike {
  currentTime: number;
  duration: number;
  onplaying: ((event: Event) => unknown) | null;
  onended: ((event: Event) => unknown) | null;
  onerror: OnErrorEventHandler;
  play(): Promise<void>;
  pause(): void;
}

export interface AudioFileVoiceOptions {
  /** Relative `audio` URLs of catalog lines are resolved against this. */
  baseUrl?: string;
  /** Used for lines that have audio but no viseme timing. */
  estimate?: TimelineEstimator;
  createAudio?: (url: string) => AudioLike;
}

export class AudioFileVoice implements Voice {
  constructor(private readonly options: AudioFileVoiceOptions = {}) {}

  speak(request: SpeechRequest, events: VoiceEvents): Playback {
    const { baseUrl, estimate, createAudio = (url: string) => new Audio(url) } = this.options;
    const source = request.line?.audio;
    let over = false;
    let playing = false;
    const fail = (message: string) => {
      if (over) return;
      over = true;
      events.error(new Error(message));
    };
    if (!source) {
      queueMicrotask(() => fail('This line has no audio'));
      return { position: () => null, stop: () => (over = true) };
    }

    const url = baseUrl ? new URL(source, baseUrl).href : source;
    const audio = createAudio(url);
    const timed = request.line?.visemes;
    let timeline: Timeline | null = timed ? timelineFromVisemes(timed) : null;
    audio.onplaying = () => {
      if (over || playing) return;
      playing = true;
      // Without recorded timing, spread an estimate over the length of the recording.
      if (!timeline && estimate) {
        const guess = estimate(request.text, request.lang);
        timeline = Number.isFinite(audio.duration) ? stretchTimeline(guess, audio.duration) : guess;
      }
      events.start();
    };
    audio.onended = () => {
      if (over) return;
      over = true;
      events.end();
    };
    audio.onerror = () => fail(`Could not play ${url}`);
    audio.play().catch((error: unknown) => fail(`Could not play ${url}: ${String(error)}`));

    return {
      position: () => (over || !playing || !timeline ? null : { timeline, time: audio.currentTime }),
      stop: () => {
        over = true;
        audio.pause();
      },
    };
  }
}
