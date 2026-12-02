/** A mouth timeline: which shapes show when. Sampling it blends neighbours (coarticulation). */
import type { LineViseme } from './catalog';
import { VISEME_IDS, type VisemeId, type VisemeWeights } from './visemes';

export interface TimelineSegment {
  /** Seconds from the start. */
  start: number;
  end: number;
  weights: VisemeWeights;
}

export interface TimelineWord {
  text: string;
  /** Position of the word in the spoken text. */
  charIndex: number;
  charLength: number;
  start: number;
  end: number;
}

export interface Timeline {
  /** Contiguous and in order: silence is a segment of `rest`. */
  segments: TimelineSegment[];
  words: TimelineWord[];
  duration: number;
}

export const COARTICULATION = {
  /** Longest time over which one shape melts into the next, seconds. */
  window: 0.075,
  /** Share of a segment that may be spent melting at each of its ends. */
  share: 0.6,
  /** How far ahead the lips start to close for M, B, P and F, V. */
  closureLead: 0.085,
} as const;

const REST: VisemeWeights = { rest: 1 };

/** The viseme that weighs most in a mix. */
export function strongestViseme(weights: VisemeWeights): VisemeId {
  let best: VisemeId = 'rest';
  for (const id of VISEME_IDS) if ((weights[id] ?? 0) > (weights[best] ?? 0)) best = id;
  return best;
}

/** Closures are only recognisable if they are complete, so neighbours may not water them down. */
const isClosure = (weights: VisemeWeights): boolean =>
  (weights.MBP ?? 0) > 0.5 || (weights.FV ?? 0) > 0.5;

function mix(a: VisemeWeights, b: VisemeWeights, t: number): VisemeWeights {
  if (t <= 0) return { ...a };
  if (t >= 1) return { ...b };
  const result: VisemeWeights = {};
  for (const id of VISEME_IDS) {
    const value = (a[id] ?? 0) * (1 - t) + (b[id] ?? 0) * t;
    if (value > 0) result[id] = value;
  }
  return result;
}

/** How much of the later shape shows exactly at the border between two segments. */
function shareAtBorder(earlier: VisemeWeights, later: VisemeWeights): number {
  const closing = isClosure(later);
  if (closing === isClosure(earlier)) return 0.5;
  return closing ? 1 : 0;
}

const ease = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

function indexAt(segments: readonly TimelineSegment[], time: number): number {
  let low = 0;
  let high = segments.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (time < segments[middle].end) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** The mouth at `time`: the current shape, already leaning towards its neighbour near a border. */
export function sampleTimeline(timeline: Timeline, time: number): VisemeWeights {
  const { segments } = timeline;
  if (!segments.length || time < segments[0].start || time >= timeline.duration) return { ...REST };
  const i = indexAt(segments, time);
  const here = segments[i];
  const length = here.end - here.start;
  const next = segments[i + 1];
  const previous = segments[i - 1];

  const melt = Math.min(COARTICULATION.window, length * COARTICULATION.share) / 2;
  let weights: VisemeWeights = { ...here.weights };

  // Both sides can overlap in a short segment before a closure, so one is laid over the other.
  if (previous) {
    const progress = (time - here.start) / melt;
    if (progress < 1) {
      const atBorder = 1 - shareAtBorder(previous.weights, here.weights);
      weights = mix(weights, previous.weights, atBorder * (1 - ease(progress)));
    }
  }
  if (next) {
    const closing = isClosure(next.weights) && !isClosure(here.weights);
    const window = closing ? Math.min(COARTICULATION.closureLead, length) : melt;
    const progress = (time - (here.end - window)) / window;
    if (progress > 0) {
      weights = mix(weights, next.weights, shareAtBorder(here.weights, next.weights) * ease(progress));
    }
  }
  return weights;
}

/** The same timeline played slower or faster so that it lasts `duration` seconds. */
export function stretchTimeline(timeline: Timeline, duration: number): Timeline {
  if (!(duration > 0) || !(timeline.duration > 0)) return timeline;
  const k = duration / timeline.duration;
  const scale = <T extends { start: number; end: number }>(item: T): T => ({
    ...item,
    start: item.start * k,
    end: item.end * k,
  });
  return { segments: timeline.segments.map(scale), words: timeline.words.map(scale), duration };
}

/** Turns the timed visemes of a recorded line into a timeline, filling the pauses with rest. */
export function timelineFromVisemes(visemes: readonly LineViseme[]): Timeline {
  const segments: TimelineSegment[] = [];
  let end = 0;
  for (const item of visemes) {
    if (item.start > end + 1e-6) segments.push({ start: end, end: item.start, weights: { ...REST } });
    segments.push({
      start: Math.max(end, item.start),
      end: item.end,
      weights: { [item.viseme]: item.weight ?? 1 },
    });
    end = item.end;
  }
  return { segments, words: [], duration: end };
}
