import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LANDMARKS } from '../src/face/defaultLandmarks';
import { formatLandmarks, parseLandmarks, yAt } from '../src/face/landmarks';

const committed = () => structuredClone(DEFAULT_LANDMARKS);

describe('base landmarks', () => {
  it('are committed, valid and match the portrait size', () => {
    expect(DEFAULT_LANDMARKS.image).toMatchObject({ width: 2048, height: 2048 });
    // PNG header: width and height are big-endian at bytes 16 and 20.
    const png = readFileSync(new URL('../assets/source/bromita_1.png', import.meta.url));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([2048, 2048]);
  });

  it('put eyes above nose above lips above chin', () => {
    const { eyes, noseBase, mouth, chin } = DEFAULT_LANDMARKS;
    const seamY = mouth.seam[10][1];
    expect(eyes.left.lower[4][1]).toBeLessThan(noseBase[1]);
    expect(noseBase[1]).toBeLessThan(seamY);
    expect(seamY).toBeLessThan(chin[1]);
  });

  it('keep the seam between the outer lip lines', () => {
    const { seam, upperOuter, lowerOuter } = DEFAULT_LANDMARKS.mouth;
    for (const [x, y] of seam.slice(2, -2)) {
      expect(yAt(upperOuter, x)).toBeLessThan(y);
      expect(yAt(lowerOuter, x)).toBeGreaterThan(y);
    }
  });

  it('survive a save and reload from the calibration overlay', () => {
    expect(parseLandmarks(JSON.parse(formatLandmarks(committed())))).toEqual(DEFAULT_LANDMARKS);
  });
});

describe('parseLandmarks', () => {
  it.each([
    ['nothing', () => null],
    ['an unknown version', () => ({ ...committed(), version: 2 })],
    ['a missing mouth', () => ({ ...committed(), mouth: undefined })],
    ['a point outside the image', () => ({ ...committed(), chin: [5000, 10] })],
    ['a non-numeric point', () => ({ ...committed(), noseBase: ['a', 1] })],
    [
      'a seam that runs backwards',
      () => {
        const data = committed();
        data.mouth.seam.reverse();
        return data;
      },
    ],
    ['a nose below the lips', () => ({ ...committed(), noseBase: [1000, 1900] })],
  ])('rejects %s', (_name, make) => {
    expect(() => parseLandmarks(make())).toThrow(/Invalid face landmarks/);
  });
});

describe('yAt', () => {
  const line: Array<[number, number]> = [
    [0, 10],
    [10, 20],
    [20, 0],
  ];

  it('interpolates and holds the end values', () => {
    expect(yAt(line, 5)).toBe(15);
    expect(yAt(line, 15)).toBe(10);
    expect(yAt(line, -4)).toBe(10);
    expect(yAt(line, 99)).toBe(0);
  });
});
