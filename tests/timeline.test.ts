import { describe, expect, it } from 'vitest';
import { MouthMotion } from '../src/face/mouthMotion';
import { DEFAULT_LEAD } from '../src/speech/SpeechPlayer';
import {
  sampleTimeline,
  stretchTimeline,
  strongestViseme,
  timelineFromVisemes,
  type Timeline,
} from '../src/speech/timeline';
import { VISEME_IDS, type VisemeId } from '../src/speech/visemes';

/** A timeline from [viseme, seconds] pairs. */
function timeline(...parts: Array<[VisemeId, number]>): Timeline {
  let t = 0;
  return timelineFromVisemes(parts.map(([viseme, d]) => ({ viseme, start: t, end: (t += d) })));
}

const at = (line: Timeline, time: number, id: VisemeId) => sampleTimeline(line, time)[id] ?? 0;

describe('timelineFromVisemes', () => {
  it('fills pauses with rest and ends with the last shape', () => {
    const line = timelineFromVisemes([
      { viseme: 'AI', start: 0.2, end: 0.4 },
      { viseme: 'O', start: 0.7, end: 0.9, weight: 0.5 },
    ]);
    expect(line.segments.map((s) => Object.keys(s.weights)[0])).toEqual(['rest', 'AI', 'rest', 'O']);
    expect(line.segments[3].weights).toEqual({ O: 0.5 });
    expect(line.duration).toBe(0.9);
  });
});

describe('sampleTimeline', () => {
  const line = timeline(['AI', 0.2], ['E', 0.2], ['O', 0.2]);

  it('shows the shape of the segment in its middle', () => {
    expect(sampleTimeline(line, 0.1)).toEqual({ AI: 1 });
    expect(sampleTimeline(line, 0.3)).toEqual({ E: 1 });
  });

  it('is at rest before the start and from the end on', () => {
    expect(sampleTimeline(line, -0.1)).toEqual({ rest: 1 });
    expect(sampleTimeline(line, line.duration)).toEqual({ rest: 1 });
    expect(sampleTimeline({ segments: [], words: [], duration: 0 }, 0)).toEqual({ rest: 1 });
  });

  it('is half way between two shapes at their border', () => {
    expect(at(line, 0.2, 'AI')).toBeCloseTo(0.5, 3);
    expect(at(line, 0.2, 'E')).toBeCloseTo(0.5, 3);
  });

  it('looks one shape ahead before the border', () => {
    expect(at(line, 0.185, 'E')).toBeGreaterThan(0.05);
    expect(at(line, 0.215, 'AI')).toBeGreaterThan(0.05);
  });

  it('never jumps: neighbouring samples differ only slightly', () => {
    const busy = timeline(
      ['AI', 0.09], ['MBP', 0.06], ['O', 0.04], ['FV', 0.08], ['E', 0.12], ['MBP', 0.05],
      ['FV', 0.05], ['rest', 0.2], ['L', 0.06], ['UW', 0.03], ['etc', 0.07],
    );
    let previous = sampleTimeline(busy, 0);
    for (let t = 0.0005; t < busy.duration - 0.0005; t += 0.0005) {
      const now = sampleTimeline(busy, t);
      const total = VISEME_IDS.reduce((sum, id) => sum + (now[id] ?? 0), 0);
      expect(total).toBeCloseTo(1, 6);
      for (const id of VISEME_IDS) {
        // Sampled every half millisecond, even the quickest lip release moves less than this.
        expect(Math.abs((now[id] ?? 0) - (previous[id] ?? 0)), `${id} at ${t}`).toBeLessThan(0.1);
      }
      previous = now;
    }
  });

  it('closes completely for M, B and P, starting early', () => {
    const word = timeline(['AI', 0.15], ['MBP', 0.05], ['AI', 0.15]);
    for (let t = 0.15; t < 0.2; t += 0.005) expect(at(word, t, 'MBP')).toBeGreaterThan(0.99);
    expect(at(word, 0.12, 'MBP')).toBeGreaterThan(0.2);
    expect(at(word, 0.24, 'MBP')).toBe(0);
  });

  it('blends a very short shape instead of popping to it', () => {
    const quick = timeline(['AI', 0.15], ['E', 0.02], ['AI', 0.15]);
    let peak = 0;
    for (let t = 0.14; t < 0.19; t += 0.001) peak = Math.max(peak, at(quick, t, 'E'));
    expect(peak).toBeGreaterThan(0.5);
    expect(at(quick, 0.17, 'E')).toBeLessThan(1);
  });
});

describe('stretchTimeline', () => {
  it('rescales segments, words and duration', () => {
    const line = timeline(['AI', 0.2], ['O', 0.2]);
    line.words.push({ text: 'a', charIndex: 0, charLength: 1, start: 0.2, end: 0.4 });
    const slow = stretchTimeline(line, 1.2);
    expect(slow.duration).toBe(1.2);
    expect(slow.segments[1].start).toBeCloseTo(0.6);
    expect(slow.words[0].end).toBeCloseTo(1.2);
    expect(line.duration).toBeCloseTo(0.4);
  });

  it('ignores impossible durations', () => {
    const line = timeline(['AI', 0.2]);
    expect(stretchTimeline(line, 0)).toBe(line);
    expect(stretchTimeline(line, Number.NaN)).toBe(line);
  });
});

describe('timeline through the springs, as drawn', () => {
  /** Plays a timeline at 60 fps the way the player and renderer do. */
  function perform(line: Timeline) {
    const motion = new MouthMotion();
    const frames = [];
    for (let t = 0; t < line.duration + 0.5; t += 1 / 60) {
      motion.setVisemes(sampleTimeline(line, t + DEFAULT_LEAD));
      frames.push({ t, ...motion.step(1 / 60) });
    }
    return frames;
  }

  it.each([0.05, 0.07, 0.09])('visibly closes the lips for an M lasting %d s', (length) => {
    const line = timeline(['AI', 0.2], ['MBP', length], ['AI', 0.2]);
    const during = perform(line).filter((f) => f.t > 0.15 && f.t < 0.2 + length + 0.05);
    const closest = during.reduce((a, b) => (a.pose.jawOpen < b.pose.jawOpen ? a : b));
    expect(closest.pose.jawOpen).toBeLessThan(0.16);
    expect(closest.pose.lipPress).toBeGreaterThan(0.7);
    expect(strongestViseme(closest.weights)).toBe('MBP');
  });

  it('rounds the lips for a short O between spread vowels', () => {
    const line = timeline(['E', 0.15], ['O', 0.1], ['E', 0.15]);
    const roundest = Math.max(...perform(line).map((f) => f.pose.lipRound));
    expect(roundest).toBeGreaterThan(0.55);
  });

  it('is shut again shortly after the sound ends', () => {
    const line = timeline(['AI', 0.3]);
    const late = perform(line).filter((f) => f.t > line.duration + 0.2);
    expect(Math.max(...late.map((f) => f.pose.jawOpen))).toBeLessThan(0.02);
  });
});
