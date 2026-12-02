/** Smooths the mouth: whatever is asked for, the lips travel there on springs. */
import {
  POSE_KEYS,
  poseFromWeights,
  REST_POSE,
  VISEME_IDS,
  type MouthPose,
  type PoseKey,
  type VisemeId,
  type VisemeWeights,
} from '../speech/visemes';
import type { MouthFrame } from './drivers/MouthDriver';
import { Spring } from './spring';

/** rad/s per parameter. The jaw is heavy, the lips are quick. */
const STIFFNESS: Record<PoseKey, number> = {
  jawOpen: 34,
  lipSpread: 30,
  lipRound: 30,
  upperLipRaise: 40,
  lowerLipDrop: 44,
  lipPress: 60,
  tongue: 48,
};
/** Closing is quicker than opening, so that a short M, B or P still meets. */
const JAW_CLOSING = 52;
const WEIGHT_STIFFNESS = 42;

export class MouthMotion {
  private readonly pose = new Map<PoseKey, Spring>(POSE_KEYS.map((key) => [key, new Spring()]));
  private readonly weights = new Map<VisemeId, Spring>(
    VISEME_IDS.map((id) => [id, new Spring(id === 'rest' ? 1 : 0)]),
  );
  private targetPose: MouthPose = { ...REST_POSE };
  private targetWeights: VisemeWeights = { rest: 1 };

  /** Ask for a mix of visemes. */
  setVisemes(weights: VisemeWeights): void {
    this.targetWeights = weights;
    this.targetPose = poseFromWeights(weights);
  }

  /** Ask for exact pose parameters (debug sliders). */
  setPose(pose: MouthPose): void {
    this.targetWeights = {};
    this.targetPose = { ...pose };
  }

  step(dt: number): MouthFrame {
    const pose = { ...REST_POSE };
    for (const key of POSE_KEYS) {
      const spring = this.pose.get(key)!;
      const target = this.targetPose[key];
      const closing = key === 'jawOpen' && target < spring.value;
      pose[key] = spring.step(target, closing ? JAW_CLOSING : STIFFNESS[key], dt);
    }
    const weights: VisemeWeights = {};
    for (const id of VISEME_IDS) {
      const value = this.weights.get(id)!.step(this.targetWeights[id] ?? 0, WEIGHT_STIFFNESS, dt);
      if (value > 0.001) weights[id] = value;
    }
    return { pose, weights };
  }
}

/** The viseme that currently weighs most. */
export function dominantViseme(weights: VisemeWeights): VisemeId {
  let best: VisemeId = 'rest';
  for (const id of VISEME_IDS) if ((weights[id] ?? 0) > (weights[best] ?? 0)) best = id;
  return best;
}
