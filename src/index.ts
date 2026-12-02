/** Public API of the BroSonnet talking face module. */
import { DEFAULT_LANDMARKS } from './face/defaultLandmarks';
import { FaceRenderer, type RendererKind, type RendererState } from './face/FaceRenderer';
import { parseLandmarks, type FaceLandmarks, type Point } from './face/landmarks';
import { clampPose, type MouthPose, type VisemeId, type VisemeWeights } from './speech/visemes';

export interface FaceOptions {
  /** URL of the base portrait. Defaults to the copy shipped next to the built module. */
  portraitUrl?: string;
  /** Landmarks matching the portrait. Defaults to those of the approved base portrait. */
  landmarks?: FaceLandmarks;
  /** Drawing backend. `auto` (default) uses WebGL2 and falls back to Canvas2D. */
  renderer?: 'auto' | RendererKind;
  /** Blinking, breathing and head movement. Default true. */
  idle?: boolean;
}

/** Tools for the demo harness: inspect the mouth and calibrate the landmarks. */
export interface FaceDebug {
  /** Hold exact pose parameters. */
  setPose(pose: Partial<MouthPose>): void;
  holdViseme(id: VisemeId): void;
  blink(): void;
  /** Freeze the eyelids at a closure (0 … 1), or `null` to release them. */
  holdBlink(closure: number | null): void;
  getState(): RendererState;
  getLandmarks(): FaceLandmarks;
  setLandmarks(landmarks: FaceLandmarks): void;
  imageToContainer(point: Point): Point;
}

export interface BroSonnetFace {
  /** Shape the mouth from viseme IDs, e.g. `{ AI: 1 }` or a blend. Movement is smoothed. */
  setVisemes(weights: VisemeWeights): void;
  /** Turn blinking, breathing and head movement on or off. */
  setIdle(enabled: boolean): void;
  readonly debug: FaceDebug;
  destroy(): void;
}

// Kept out of `new URL(…)`'s literal form so the bundler does not inline the 5 MB picture.
const SHIPPED_PORTRAIT = './assets/bromita_1.png';

async function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = url;
  try {
    await image.decode();
  } catch {
    throw new Error(`Could not load the portrait from ${url}`);
  }
  return image;
}

export async function createBroSonnetFace(
  container: HTMLElement,
  options: FaceOptions = {},
): Promise<BroSonnetFace> {
  let landmarks = parseLandmarks(options.landmarks ?? DEFAULT_LANDMARKS);
  const url =
    options.portraitUrl ?? new URL(/* @vite-ignore */ SHIPPED_PORTRAIT, import.meta.url).href;
  const image = await loadImage(url);
  const { width, height } = landmarks.image;
  if (image.naturalWidth !== width || image.naturalHeight !== height) {
    throw new Error('The portrait size does not match the landmarks');
  }
  const renderer = new FaceRenderer(container, image, landmarks, { renderer: options.renderer });
  renderer.setIdle(options.idle ?? true);

  return {
    setVisemes: (weights) => renderer.setVisemes(weights),
    setIdle: (enabled) => renderer.setIdle(enabled),
    debug: {
      setPose: (pose) => renderer.setPose(clampPose(pose)),
      holdViseme: (id) => renderer.setVisemes({ [id]: 1 }),
      blink: () => renderer.blink(),
      holdBlink: (closure) => renderer.holdBlink(closure),
      getState: () => renderer.state(),
      getLandmarks: () => structuredClone(landmarks),
      setLandmarks(next) {
        landmarks = parseLandmarks(structuredClone(next));
        renderer.setLandmarks(landmarks);
      },
      imageToContainer: (point) => renderer.imageToContainer(point),
    },
    destroy: () => renderer.destroy(),
  };
}

export type { RendererKind, RendererState } from './face/FaceRenderer';
export { checkLine, parseLine, createCatalog } from './speech/catalog';
export type { VoiceLine, LineViseme, LineCatalog } from './speech/catalog';
export { parseLandmarks, formatLandmarks, loadLandmarks } from './face/landmarks';
export type { FaceLandmarks, EyeLandmarks, Point } from './face/landmarks';
export {
  VISEME_IDS,
  VISEME_POSES,
  PHONEMES,
  PHONEME_VISEMES,
  phonemeToVisemes,
  type Phoneme,
  POSE_KEYS,
  POSE_RANGES,
  REST_POSE,
  isVisemeId,
  type VisemeId,
  type VisemeWeights,
  type MouthPose,
  type PoseKey,
} from './speech/visemes';
