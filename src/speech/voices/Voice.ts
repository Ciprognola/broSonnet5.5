/**
 * A voice provider turns text (or a catalog line) into sound and tells the player where in the
 * mouth timeline that sound currently is. Cloud or local TTS engines plug in behind this interface.
 */
import type { VoiceLine } from '../catalog';
import type { Timeline } from '../timeline';

export interface SpeechRequest {
  text: string;
  /** BCP 47 language tag. */
  lang: string;
  /** Set when a catalog line is being spoken. */
  line?: VoiceLine;
}

/** Callbacks a voice must call. After `end` or `error` it calls nothing more. */
export interface VoiceEvents {
  start(): void;
  end(): void;
  error(error: Error): void;
}

export interface Playback {
  /**
   * Called every frame with a monotonic time in seconds. Returns the timeline and the position in
   * it that matches the sound right now, or `null` while there is no sound.
   */
  position(now: number): { timeline: Timeline; time: number } | null;
  /** Silence immediately. No callbacks follow. */
  stop(): void;
}

export interface Voice {
  speak(request: SpeechRequest, events: VoiceEvents): Playback;
}

/** Text → estimated mouth timeline, for voices that do not report timing themselves. */
export type TimelineEstimator = (text: string, lang: string) => Timeline;
