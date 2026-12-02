import type { MouthPose, VisemeWeights } from '../../speech/visemes';
import type { FaceLandmarks } from '../landmarks';
import type { HeadTransform, ViewTransform } from '../view';

/**
 * What the mouth should look like right now. A mesh-warp driver reads `pose`; a sprite driver reads
 * `weights` and cross-fades the matching images. Both are already smoothed.
 */
export interface MouthFrame {
  pose: MouthPose;
  weights: VisemeWeights;
}

export interface DrawParams {
  view: ViewTransform;
  head: HeadTransform;
}

/**
 * Draws the portrait with its mouth. The driver paints the whole picture because a warping mouth
 * and its surroundings have to share one surface.
 */
export interface MouthDriver {
  setPose(frame: MouthFrame): void;
  setLandmarks(landmarks: FaceLandmarks): void;
  draw(params: DrawParams): void;
  dispose(): void;
}
