// Runs Vitest from the on-disk spelling of the repo path. Windows terminals (VS Code, Git Bash)
// may start in "c:\..." while the disk says "C:\...". Vitest then loads itself twice and every
// suite fails with "Cannot read properties of undefined (reading 'config')".
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync.native(fileURLToPath(new URL('..', import.meta.url)));
const vitest = join(root, 'node_modules', 'vitest', 'vitest.mjs');
const result = spawnSync(process.execPath, [vitest, ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
