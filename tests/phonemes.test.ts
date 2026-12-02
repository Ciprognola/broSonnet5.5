import { describe, expect, it } from 'vitest';
import {
  isVisemeId,
  PHONEME_VISEMES,
  PHONEMES,
  phonemeToVisemes,
  VISEME_IDS,
} from '../src/speech/visemes';

describe('phoneme → viseme table', () => {
  it('covers every phoneme with valid viseme weights that add up to at most one', () => {
    for (const phoneme of PHONEMES) {
      const shapes = PHONEME_VISEMES[phoneme];
      expect(shapes.length, phoneme).toBeGreaterThan(0);
      for (const shape of shapes) {
        expect(Object.keys(shape).every(isVisemeId), phoneme).toBe(true);
        const total = Object.values(shape).reduce((sum, w) => sum + w, 0);
        expect(total, phoneme).toBeGreaterThan(0.5);
        expect(total, phoneme).toBeLessThanOrEqual(1);
      }
    }
  });

  it('can reach every viseme', () => {
    const reached = new Set(
      PHONEMES.flatMap((p) => PHONEME_VISEMES[p].flatMap((shape) => Object.keys(shape))),
    );
    expect([...reached].sort()).toEqual([...VISEME_IDS].sort());
  });

  it.each([
    ['M', 'MBP'],
    ['B', 'MBP'],
    ['P', 'MBP'],
    ['F', 'FV'],
    ['V', 'FV'],
    ['L', 'L'],
    ['TH', 'L'],
    ['AA', 'AI'],
    ['IY', 'E'],
    ['AO', 'O'],
    ['UW', 'UW'],
    ['S', 'etc'],
    ['T', 'etc'],
    ['K', 'etc'],
    ['SIL', 'rest'],
  ])('shows %s mostly as %s', (phoneme, viseme) => {
    const [shape] = phonemeToVisemes(phoneme);
    const strongest = Object.entries(shape).sort((a, b) => b[1] - a[1])[0][0];
    expect(strongest).toBe(viseme);
  });

  it('moves diphthongs through two shapes', () => {
    expect(phonemeToVisemes('OW')).toHaveLength(2);
    expect(phonemeToVisemes('AY')).toHaveLength(2);
  });

  it('understands stress digits and tolerates unknown symbols', () => {
    expect(phonemeToVisemes('iy1')).toBe(PHONEME_VISEMES.IY);
    expect(phonemeToVisemes('AH0')).toBe(PHONEME_VISEMES.AX);
    expect(phonemeToVisemes('AH1')).toBe(PHONEME_VISEMES.AH);
    expect(phonemeToVisemes('??')).toEqual([{ etc: 0.6 }]);
  });
});
