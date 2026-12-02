import { describe, expect, it } from 'vitest';
import { dominantViseme, MouthMotion } from '../src/face/mouthMotion';
import { Spring } from '../src/face/spring';
import { REST_POSE, VISEME_POSES } from '../src/speech/visemes';
import { fitView } from '../src/face/view';

const FRAME = 1 / 60;

function run(motion: MouthMotion, seconds: number) {
  let frame = motion.step(0);
  for (let t = 0; t < seconds; t += FRAME) frame = motion.step(FRAME);
  return frame;
}

describe('Spring', () => {
  it('approaches the target without overshooting or jumping', () => {
    const spring = new Spring();
    let previous = 0;
    for (let i = 0; i < 60; i++) {
      const value = spring.step(1, 34, FRAME);
      expect(value).toBeGreaterThanOrEqual(previous);
      expect(value).toBeLessThanOrEqual(1);
      expect(value - previous).toBeLessThan(0.25);
      previous = value;
    }
    expect(spring.value).toBe(1);
  });

  it('gives the same motion at any frame rate', () => {
    const slow = new Spring();
    const fast = new Spring();
    slow.step(1, 30, 0.1);
    for (let i = 0; i < 100; i++) fast.step(1, 30, 0.001);
    expect(fast.value).toBeCloseTo(slow.value, 6);
  });

  it('stays stable after a very long frame', () => {
    const spring = new Spring();
    expect(spring.step(1, 60, 5)).toBeCloseTo(1, 6);
  });
});

describe('MouthMotion', () => {
  it('starts at rest', () => {
    const frame = new MouthMotion().step(FRAME);
    expect(frame.pose).toEqual(REST_POSE);
    expect(dominantViseme(frame.weights)).toBe('rest');
  });

  it('gets most of the way to a viseme within 150 ms', () => {
    const motion = new MouthMotion();
    motion.setVisemes({ AI: 1 });
    const frame = run(motion, 0.15);
    expect(frame.pose.jawOpen).toBeGreaterThan(0.9 * VISEME_POSES.AI.jawOpen);
    expect(dominantViseme(frame.weights)).toBe('AI');
  });

  it('returns exactly to the photograph afterwards', () => {
    const motion = new MouthMotion();
    motion.setVisemes({ O: 1 });
    run(motion, 0.3);
    motion.setVisemes({ rest: 1 });
    expect(run(motion, 1).pose).toEqual(REST_POSE);
  });

  it('closes the lips within the length of a short M', () => {
    const motion = new MouthMotion();
    motion.setVisemes({ AI: 1 });
    run(motion, 0.3);
    motion.setVisemes({ MBP: 1 });
    const frame = run(motion, 0.08);
    expect(frame.pose.jawOpen).toBeLessThan(0.15);
    expect(frame.pose.lipPress).toBeGreaterThan(0.9);
  });
});

describe('fitView', () => {
  it('fits the whole picture, centred and standing on the bottom edge', () => {
    expect(fitView(1000, 500, 2000, 2000)).toMatchObject({ scale: 0.25, offsetX: 250, offsetY: 0 });
    expect(fitView(500, 1000, 2000, 2000)).toMatchObject({ scale: 0.25, offsetX: 0, offsetY: 500 });
  });
});
