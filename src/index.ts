/** Public API of the BroSonnet talking face module. */
import { DEFAULT_LANDMARKS } from './face/defaultLandmarks';
import { FaceRenderer } from './face/FaceRenderer';
import { parseLandmarks, type FaceLandmarks, type Point } from './face/landmarks';
import { clampPose, VISEME_POSES, type MouthPose, type VisemeId } from './speech/visemes';

export interface FaceOptions {
  /** URL of the base portrait. Defaults to the copy shipped next to the built module. */
  portraitUrl?: string;
  /** Landmarks matching the portrait. Defaults to those of the approved base portrait. */
  landmarks?: FaceLandmarks;
}

/** Tools for the demo harness: inspect the mouth and calibrate the landmarks. */
export interface FaceDebug {
  setPose(pose: Partial<MouthPose>): void;
  holdViseme(id: VisemeId): void;
  getLandmarks(): FaceLandmarks;
  setLandmarks(landmarks: FaceLandmarks): void;
  imageToContainer(point: Point): Point;
}

export interface BroSonnetFace {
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
  const url = options.portraitUrl ?? new URL(/* @vite-ignore */ SHIPPED_PORTRAIT, import.meta.url).href;
  const image = await loadImage(url);
  if (image.naturalWidth !== landmarks.image.width || image.naturalHeight !== landmarks.image.height) {
    throw new Error('The portrait size does not match the landmarks');
  }
  const renderer = new FaceRenderer(container, image, landmarks);

  return {
    debug: {
      setPose: (pose) => renderer.setPose(clampPose(pose)),
      holdViseme: (id) => renderer.setPose({ ...VISEME_POSES[id] }),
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

export { parseLandmarks, formatLandmarks, loadLandmarks } from './face/landmarks';
export type { FaceLandmarks, EyeLandmarks, Point } from './face/landmarks';
export {
  VISEME_IDS,
  VISEME_POSES,
  POSE_KEYS,
  POSE_RANGES,
  REST_POSE,
  isVisemeId,
  type VisemeId,
  type VisemeWeights,
  type MouthPose,
  type PoseKey,
} from './speech/visemes';
