// Library build: one framework-free ES module in dist/, with the runtime assets beside it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const fromRoot = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

/** Runtime files copied verbatim into dist/assets (library mode would otherwise inline them). */
const RUNTIME_ASSETS: Record<string, string> = {
  'assets/bromita_1.png': './assets/source/bromita_1.png',
  'assets/base.landmarks.json': './assets/face/base.landmarks.json',
};

function copyRuntimeAssets(): Plugin {
  return {
    name: 'brosonnet-copy-runtime-assets',
    generateBundle() {
      for (const [fileName, source] of Object.entries(RUNTIME_ASSETS)) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(fromRoot(source)) });
      }
    },
  };
}

export default defineConfig({
  publicDir: false,
  plugins: [copyRuntimeAssets()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    lib: {
      entry: fromRoot('./src/index.ts'),
      formats: ['es'],
      fileName: () => 'brosonnet-face.js',
    },
  },
});
