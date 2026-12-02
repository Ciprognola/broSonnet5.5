import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VISEME_IDS, isVisemeId } from '../src/index';

describe('viseme contract', () => {
  it('uses exactly the IDs from the sprint brief', () => {
    expect([...VISEME_IDS]).toEqual(['rest', 'MBP', 'AI', 'E', 'O', 'UW', 'FV', 'L', 'etc']);
  });

  it('matches the file names requested from Firefly', () => {
    const prompts = readFileSync(new URL('../docs/art/firefly-prompts.md', import.meta.url), 'utf8');
    for (const id of VISEME_IDS) expect(prompts).toContain(`viseme_${id}.png`);
  });

  it('recognises only known IDs', () => {
    expect(isVisemeId('MBP')).toBe(true);
    expect(isVisemeId('mbp')).toBe(false);
    expect(isVisemeId(3)).toBe(false);
  });
});
