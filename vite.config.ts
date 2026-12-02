// Dev server for the demo harness (`npm run dev`). The library build lives in vite.lib.config.ts.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: 'demo',
  publicDir: false,
  server: {
    port: 5173,
    fs: { allow: [repoRoot] },
  },
});
