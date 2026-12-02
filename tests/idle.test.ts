import { describe, expect, it } from 'vitest';
import { DEFAULT_LANDMARKS } from '../src/face/defaultLandmarks';
import { lidColumns, lidVertices } from '../src/face/eyelids';
import { BLINK, BLINK_SECONDS, blinkCurve, Idle } from '../src/face/idle';

const FRAME = 1 / 120;

function random(seed: number): () => number {
  return () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
}

/** Runs the idle layer and returns the start time of every blink plus every head transform. */
function watch(seconds: number, speech = 0) {
  const idle = new Idle(random(11));
  const starts: number[] = [];
  const heads = [];
  let open = true;
  for (let t = FRAME; t < seconds; t += FRAME) {
    const { blink, head } = idle.step(FRAME, speech);
    heads.push(head);
    if (open && blink > 0) starts.push(t);
    open = blink === 0;
  }
  return { starts, heads };
}

describe('blinking', () => {
  it('takes 120–150 ms and shuts the eye completely', () => {
    expect(BLINK_SECONDS).toBeGreaterThanOrEqual(0.12);
    expect(BLINK_SECONDS).toBeLessThanOrEqual(0.15);
    expect(blinkCurve(0)).toBe(0);
    expect(blinkCurve(BLINK.closing + 0.01)).toBe(1);
    expect(blinkCurve(BLINK_SECONDS)).toBe(0);
  });

  it('comes every 2–6 seconds, with an occasional double blink', () => {
    const { starts } = watch(600);
    const gaps = starts.slice(1).map((t, i) => t - starts[i]);
    const doubles = gaps.filter((gap) => gap < 0.4);
    const singles = gaps.filter((gap) => gap >= 0.4);
    expect(doubles.length / gaps.length).toBeGreaterThan(0.04);
    expect(doubles.length / gaps.length).toBeLessThan(0.3);
    expect(Math.min(...singles)).toBeGreaterThanOrEqual(BLINK.minGap);
    expect(Math.max(...singles)).toBeLessThanOrEqual(BLINK.maxGap + BLINK_SECONDS + 0.05);
  });
});

describe('breathing and head movement', () => {
  it.each([0, 1])('stays tiny with speech energy %d', (speech) => {
    const { heads } = watch(120, speech);
    for (const head of heads) {
      expect(head.breath).toBeGreaterThanOrEqual(1);
      expect(head.breath).toBeLessThanOrEqual(1.005);
      expect(Math.abs(head.angle)).toBeLessThanOrEqual(Math.PI / 180);
      expect(Math.hypot(head.dx, head.dy)).toBeLessThan(18);
    }
  });

  it('moves smoothly from frame to frame', () => {
    const { heads } = watch(60);
    for (let i = 1; i < heads.length; i++) {
      expect(Math.abs(heads[i].dy - heads[i - 1].dy)).toBeLessThan(0.2);
      expect(Math.abs(heads[i].angle - heads[i - 1].angle)).toBeLessThan(0.0005);
    }
  });

  it('nods a little more while speaking', () => {
    const mean = (speech: number) => {
      const { heads } = watch(40, speech);
      return heads.reduce((sum, h) => sum + h.dy, 0) / heads.length;
    };
    expect(mean(1)).toBeGreaterThan(mean(0) + 4);
  });

  it('comes to a complete stop when switched off, and starts again', () => {
    const idle = new Idle(random(3));
    for (let i = 0; i < 600; i++) idle.step(FRAME);
    idle.setEnabled(false);
    let frame = idle.step(FRAME);
    for (let i = 0; i < 1200; i++) frame = idle.step(FRAME);
    expect(Math.abs(frame.head.angle) + Math.abs(frame.head.dx) + Math.abs(frame.head.dy)).toBe(0);
    expect(frame.head.breath).toBe(1);
    let blinked = 0;
    for (let i = 0; i < 2000; i++) blinked = Math.max(blinked, idle.step(FRAME).blink);
    expect(blinked).toBe(0);
    idle.setEnabled(true);
    for (let i = 0; i < 2000; i++) blinked = Math.max(blinked, idle.step(FRAME).blink);
    expect(blinked).toBeGreaterThan(0.9);
  });
});

describe('eyelids', () => {
  const eyes = [DEFAULT_LANDMARKS.eyes.left, DEFAULT_LANDMARKS.eyes.right];

  it('travel from the upper lid line to just past the lower one', () => {
    for (const eye of eyes) {
      const columns = lidColumns(eye);
      for (const column of columns) {
        expect(column.travel).toBeGreaterThanOrEqual(0);
        expect(column.top + column.travel).toBeGreaterThanOrEqual(column.bottom - 0.01);
        expect(column.top + column.travel).toBeLessThan(column.bottom + 20);
      }
    }
  });

  it('never reach up to the eyebrows or down to the lower rim of the glasses', () => {
    for (const eye of eyes) {
      const columns = lidColumns(eye);
      const out = new Float32Array(columns.length * 6 * 6);
      lidVertices(columns, 1, out);
      const highest = Math.min(...eye.upper.map((p) => p[1]));
      const lowest = Math.max(...eye.lower.map((p) => p[1]));
      for (let i = 0; i < out.length; i += 6) {
        expect(out[i + 1]).toBeGreaterThan(highest - 30);
        expect(out[i + 1]).toBeLessThan(lowest + 30);
        expect(out[i + 2]).toBeLessThan(lowest + 80);
      }
    }
  });
});
