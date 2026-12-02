// Dev server for the demo harness (`npm run dev`). The library build lives in vite.lib.config.ts.
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { formatLandmarks, parseLandmarks } from './src/face/landmarks.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const landmarksFile = fileURLToPath(new URL('./assets/face/base.landmarks.json', import.meta.url));

/** Lets the calibration overlay write nudged landmarks back into the repo. Dev server only. */
function saveLandmarks(): Plugin {
  return {
    name: 'brosonnet-save-landmarks',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__landmarks', (request, response) => {
        const reply = (status: number, message: string) => {
          response.statusCode = status;
          response.end(message);
        };
        // Requiring a JSON content type keeps other websites from posting here without a preflight.
        if (request.method !== 'POST' || !request.headers['content-type']?.startsWith('application/json')) {
          return reply(405, 'POST JSON only');
        }
        let body = '';
        request.on('data', (chunk) => {
          body += chunk;
          if (body.length > 100_000) request.destroy();
        });
        request.on('end', () => {
          try {
            const landmarks = parseLandmarks(JSON.parse(body));
            writeFile(landmarksFile, formatLandmarks(landmarks)).then(
              () => reply(200, 'saved'),
              (error) => reply(500, String(error)),
            );
          } catch (error) {
            reply(400, String(error));
          }
        });
      });
    },
  };
}

export default defineConfig({
  root: 'demo',
  publicDir: false,
  plugins: [saveLandmarks()],
  server: {
    port: 5173,
    fs: { allow: [repoRoot] },
  },
});
