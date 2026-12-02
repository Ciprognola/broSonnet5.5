/** Every lines/*.json, bundled at build time: adding a line means adding a file, not code. */
const files = import.meta.glob('../../lines/*.json', { eager: true, import: 'default' });

export const DEFAULT_LINE_FILES: ReadonlyArray<{ path: string; data: unknown }> = Object.entries(
  files,
)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([path, data]) => ({ path, data }));
