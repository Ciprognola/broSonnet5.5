/**
 * Viseme IDs are the contract between the speech engine and the renderer.
 * The names match docs/art/firefly-prompts.md, so a sprite driver built from those images
 * can be plugged in without touching the speech side.
 */
export const VISEME_IDS = ['rest', 'MBP', 'AI', 'E', 'O', 'UW', 'FV', 'L', 'etc'] as const;

export type VisemeId = (typeof VISEME_IDS)[number];

export function isVisemeId(value: unknown): value is VisemeId {
  return typeof value === 'string' && (VISEME_IDS as readonly string[]).includes(value);
}
