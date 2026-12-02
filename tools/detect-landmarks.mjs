// One-time dev step: `npm run landmarks` runs MediaPipe Face Landmarker on the approved base
// portrait and writes assets/face/base.landmarks.json. The result is committed; the shipped module
// never runs any ML. Re-running it overwrites manual nudges saved from the demo.
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { launchBrowser } from './lib/browser.mjs';

const root = realpathSync.native(fileURLToPath(new URL('..', import.meta.url)));
const modelDir = join(root, 'build', 'models');
const modelPath = join(modelDir, 'face_landmarker.task');
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const outPath = join(root, 'assets', 'face', 'base.landmarks.json');

if (!existsSync(modelPath)) {
  console.log('Downloading the Face Landmarker model (about 4 MB)…');
  const response = await fetch(MODEL_URL);
  if (!response.ok) throw new Error(`Model download failed: HTTP ${response.status}`);
  mkdirSync(modelDir, { recursive: true });
  writeFileSync(modelPath, Buffer.from(await response.arrayBuffer()));
}

/** One line per point keeps the committed JSON readable and its diffs small. */
const format = (value) =>
  JSON.stringify(value, null, 2).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]') + '\n';

const server = await createServer({
  configFile: false,
  root,
  logLevel: 'warn',
  server: { port: 5199 },
});
await server.listen();
const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.error(error));
  await page.goto(new URL('tools/detect-landmarks.html', server.resolvedUrls.local[0]).href);
  await page.waitForFunction(() => window.__landmarks || window.__error, null, { timeout: 120_000 });
  const error = await page.evaluate(() => window.__error);
  if (error) throw new Error(error);
  writeFileSync(outPath, format(await page.evaluate(() => window.__landmarks)));
  console.log(`Wrote ${outPath}`);
} finally {
  await browser.close();
  await server.close();
}
