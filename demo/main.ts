// Demo harness. It only uses the public API of the module (src/index.ts).
import portraitUrl from '../assets/source/bromita_1.png?url';
import { createBroSonnetFace } from '../src/index';
import { setUpCalibration } from './calibration';
import { setUpDebugPanel } from './debugPanel';
import { setUpSpeechPanel } from './speechPanel';

const stage = document.querySelector<HTMLDivElement>('#stage')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;

async function start(): Promise<void> {
  // `?renderer=canvas2d` shows the fallback for browsers without WebGL2.
  const forced = new URLSearchParams(location.search).get('renderer');
  const face = await createBroSonnetFace(stage, {
    portraitUrl,
    renderer: forced === 'canvas2d' ? 'canvas2d' : 'auto',
  });
  setUpDebugPanel(face);
  setUpCalibration(face, stage);
  status.textContent = '';
  setUpSpeechPanel(face, status);
}

start().catch((error: unknown) => {
  console.error(error);
  status.textContent = error instanceof Error ? error.message : String(error);
});
