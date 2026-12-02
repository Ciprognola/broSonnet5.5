/**
 * No sound, only the mouth: plays a line's own viseme timing, or an estimate, against the frame
 * clock. Used where the browser cannot speak.
 */
import { timelineFromVisemes, type Timeline } from '../timeline';
import type { Playback, SpeechRequest, TimelineEstimator, Voice, VoiceEvents } from './Voice';

export class SilentVoice implements Voice {
  constructor(private readonly estimate?: TimelineEstimator) {}

  speak(request: SpeechRequest, events: VoiceEvents): Playback {
    let timeline: Timeline | null = null;
    let began: number | null = null;
    let over = false;
    return {
      position: (now) => {
        if (over) return null;
        if (began === null) {
          const timed = request.line?.visemes;
          timeline = timed ? timelineFromVisemes(timed) : (this.estimate?.(request.text, request.lang) ?? null);
          if (!timeline) {
            over = true;
            events.error(new Error('This text has no mouth timing and no voice to speak it'));
            return null;
          }
          began = now;
          events.start();
        }
        const time = now - began;
        if (time >= timeline!.duration) {
          over = true;
          events.end();
          return null;
        }
        return { timeline: timeline!, time };
      },
      stop: () => {
        over = true;
      },
    };
  }
}
