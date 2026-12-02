// Demo harness. It only uses the public API of the module (src/index.ts).
import portraitUrl from '../assets/source/bromita_1.png?url';
import { createBroSonnetFace } from '../src/index';
import { setUpCalibration } from './calibration';
import { setUpDebugPanel } from './debugPanel';

const stage = document.querySelector<HTMLDivElement>('#stage')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;

async function start(): Promise<void> {
  const face = await createBroSonnetFace(stage, { portraitUrl });
  setUpDebugPanel(face);
  setUpCalibration(face, stage);
  status.textContent = '';
}

start().catch((error: unknown) => {
  console.error(error);
  status.textContent = error instanceof Error ? error.message : String(error);
});
