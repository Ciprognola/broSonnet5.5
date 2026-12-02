// `npm run visemes`: renders every viseme through the demo's debug panel in headless Chrome and
// saves one labelled sheet (plus full-size crops) to build/visemes/, for visual review.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { launchBrowser } from './lib/browser.mjs';

const root = realpathSync.native(fileURLToPath(new URL('..', import.meta.url)));
const outDir = join(root, 'build', 'visemes');
mkdirSync(outDir, { recursive: true });

/** Part of the portrait to show, in image pixels: x, y, width, height. */
const CROPS = {
  face: [520, 640, 1010, 1180],
  mouth: [780, 1070, 500, 360],
};
const EYES = [730, 710, 590, 180];
const LIDS = [0.01, 0.35, 0.65, 1];
const VISEMES = ['rest', 'MBP', 'AI', 'E', 'O', 'UW', 'FV', 'L', 'etc'];

const server = await createServer({
  configFile: join(root, 'vite.config.ts'),
  logLevel: 'warn',
  server: { port: 5198 },
});
await server.listen();
const browser = await launchBrowser();
try {
  const page = await browser.newPage({
    viewport: { width: 1500, height: 1214 },
    deviceScaleFactor: 2,
  });
  const problems = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await page.goto(server.resolvedUrls.local[0] + (process.argv[2] ?? ''));
  await page.waitForFunction(() => document.querySelector('#status')?.textContent === '');
  await page.uncheck('#idle');
  await page.waitForTimeout(1500);
  const stage = await page.locator('#stage').boundingBox();
  const scale = stage.width / 2048;

  const shots = {};
  for (const [crop, [x, y, width, height]] of Object.entries(CROPS)) {
    shots[crop] = [];
    for (const id of VISEMES) {
      await page.click(`button[data-viseme="${id}"]`);
      await page.waitForTimeout(700);
      const png = await page.screenshot({
        clip: {
          x: stage.x + x * scale,
          y: stage.y + y * scale,
          width: width * scale,
          height: height * scale,
        },
      });
      writeFileSync(join(outDir, `${crop}-${id}.png`), png);
      shots[crop].push({ id, url: `data:image/png;base64,${png.toString('base64')}` });
    }
  }

  await page.click('button[data-viseme="rest"]');
  shots.blink = [];
  for (const closure of LIDS) {
    await page.fill('#lids', String(closure));
    await page.waitForTimeout(300);
    const [x, y, width, height] = EYES;
    const clip = {
      x: stage.x + x * scale,
      y: stage.y + y * scale,
      width: width * scale,
      height: height * scale,
    };
    const png = await page.screenshot({ clip });
    writeFileSync(join(outDir, `blink-${closure}.png`), png);
    shots.blink.push({ id: `lids ${closure}`, url: `data:image/png;base64,${png.toString('base64')}` });
  }

  for (const [crop, list] of Object.entries(shots)) {
    const url = await page.evaluate(async (list) => {
      const images = await Promise.all(
        list.map(async ({ url }) => {
          const image = new Image();
          image.src = url;
          await image.decode();
          return image;
        }),
      );
      const { width, height } = images[0];
      const canvas = document.createElement('canvas');
      canvas.width = width * 3 + 8;
      canvas.height = height * Math.ceil(images.length / 3) + 8;
      const ctx = canvas.getContext('2d');
      images.forEach((image, i) => {
        const x = (i % 3) * (width + 4);
        const y = Math.floor(i / 3) * (height + 4);
        ctx.drawImage(image, x, y);
        ctx.font = `bold ${Math.round(width / 16)}px system-ui`;
        ctx.fillStyle = '#c00';
        ctx.fillText(list[i].id, x + 8, y + width / 14);
      });
      return canvas.toDataURL('image/png');
    }, list);
    writeFileSync(join(outDir, `sheet-${crop}.png`), Buffer.from(url.split(',')[1], 'base64'));
  }
  if (problems.length) throw new Error(`The page reported errors:\n${problems.join('\n')}`);
  console.log(`Wrote ${outDir}`);
} finally {
  await browser.close();
  await server.close();
}
