/**
 * The geometry of the mesh-warp mouth: how far a point of the photograph moves for a given pose.
 * Pure functions, so the "nothing tears, the glasses never move" promises can be unit tested.
 *
 * The face is cut along the lip seam. Every point belongs to the upper side or the lower side:
 *  - lower side: lip, chin and beard follow the jaw, fading out into the cheeks and the neck;
 *  - upper side: the lip barely moves, only the corners are dragged down a little;
 *  - beyond the mouth corners both sides move identically, so the cut stays closed there;
 *  - above the base of the nose nothing moves at all.
 */
import type { MouthPose } from '../speech/visemes';
import { yAt, type FaceLandmarks, type Point } from './landmarks';

/** All lengths are fractions of the half mouth width, so the rig works at any image size. */
export const RIG = {
  jawDrop: 0.4,
  upperRaise: 0.11,
  lowerDrop: 0.09,
  pressUpper: 0.062,
  pressLower: 0.092,
  bulgeUpper: 0.105,
  bulgeLower: 0.09,
  cornerLift: 0.035,
  /** Share of the jaw movement that the mouth corners follow. */
  cornerFollow: 0.32,
  /** Horizontal scale factors about the mouth centre (not lengths). */
  spreadWide: 0.12,
  spreadPucker: 0.22,
  roundNarrow: 0.05,
  /** Distance below the seam over which the lens shape of the opening becomes the jaw shape. */
  lensToJaw: 1.15,
  /** The beard ends this far below the chin line that the face model reports. */
  beardBelowChin: 0.42,
  /** Length of neck over which the jaw movement dies out. */
  neckFade: 1.45,
  upperReach: 0.78,
} as const;

export interface MouthRig {
  imageWidth: number;
  imageHeight: number;
  centerX: number;
  halfWidth: number;
  /** y of the lip seam at the centre of the mouth. */
  seamCenterY: number;
  /** Nothing at or above this line may ever move: glasses, eyes, nose. */
  protectY: number;
  seamY(x: number): number;
  upperLipHeight(x: number): number;
  lowerLipHeight(x: number): number;
  /** Bottom edge of jaw and beard; above it the lower side moves as one piece. */
  jawEdgeY(x: number): number;
}

export function buildRig(landmarks: FaceLandmarks): MouthRig {
  const { seam, upperOuter, lowerOuter } = landmarks.mouth;
  const first = seam[0];
  const last = seam[seam.length - 1];
  const centerX = (first[0] + last[0]) / 2;
  const halfWidth = (last[0] - first[0]) / 2;
  const seamCenterY = yAt(seam, centerX);
  const protectY = landmarks.noseBase[1] + 0.03 * halfWidth;
  const lipHeight = (outer: Point[], sign: number) => (x: number) =>
    Math.max(0.1 * halfWidth, sign * (yAt(outer, x) - yAt(seam, x)));
  const jaw = landmarks.jaw;

  return {
    imageWidth: landmarks.image.width,
    imageHeight: landmarks.image.height,
    centerX,
    halfWidth,
    seamCenterY,
    protectY,
    seamY: (x) => yAt(seam, x),
    upperLipHeight: lipHeight(upperOuter, -1),
    lowerLipHeight: lipHeight(lowerOuter, 1),
    jawEdgeY: (x) =>
      Math.max(seamCenterY + 0.9 * halfWidth, yAt(jaw, x) + RIG.beardBelowChin * halfWidth),
  };
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** 0 at the seam, 1 at the outer edge of the lip, back to 0 in the skin beyond it. */
function lipBand(d: number, lipHeight: number, tail: number): number {
  return d < lipHeight
    ? smoothstep(0, lipHeight, d)
    : 1 - smoothstep(lipHeight, lipHeight + tail, d);
}

/** A bump without kinks: 1 at u = 0, flat zero from |u| = reach outwards. */
function softBump(u: number, reach: number): number {
  const t = u / reach;
  return Math.abs(t) >= 1 ? 0 : (1 - t * t) * (1 - t * t);
}

/** Cross-section of the open mouth: 1 in the middle, 0 at the (possibly pulled-in) corners. */
export function openingProfile(pose: MouthPose, u: number): number {
  const reach = 1 - 0.22 * pose.lipRound;
  const t = Math.abs(u) / reach;
  if (t >= 1) return 0;
  const wide = 0.62 + 0.12 * Math.max(0, pose.lipSpread);
  const exponent = wide + (0.56 - wide) * pose.lipRound;
  return Math.pow(1 - t * t, exponent);
}

export interface Offset {
  dx: number;
  dy: number;
}

/**
 * Displacement of the photograph's point (x, y) under `pose`. `lower` says which side of the seam
 * the point belongs to, which only matters for points on the seam itself.
 */
export function displace(
  rig: MouthRig,
  pose: MouthPose,
  x: number,
  y: number,
  lower: boolean,
  out: Offset = { dx: 0, dy: 0 },
): Offset {
  out.dx = 0;
  out.dy = 0;
  if (y <= rig.protectY) return out;

  const w = rig.halfWidth;
  const u = (x - rig.centerX) / w;
  const au = Math.abs(u);
  if (au >= 3) return out;

  const seam = rig.seamY(x);
  const d = Math.abs(y - seam);
  // The opening has sharp corners at the seam itself. Further from the seam that sharpness has to
  // melt away, or it would crease the skin above and below the mouth corners.
  const sharp = openingProfile(pose, u);
  const lens = sharp + (softBump(u, 1.35) - sharp) * smoothstep(0, 0.5 * w, d);
  const lipArch = softBump(u, 1.15);
  const corner = RIG.cornerFollow * (1 - smoothstep(1, 2.2, au));
  const jaw = pose.jawOpen * RIG.jawDrop * w;
  const raise = pose.upperLipRaise * RIG.upperRaise * w;

  let dy: number;
  if (lower) {
    const atSeam = corner + (1 - RIG.cornerFollow) * lens;
    const lateral = 1 - smoothstep(0.9, 2.75, au);
    const edge = rig.jawEdgeY(x);
    const vertical = 1 - smoothstep(edge, edge + RIG.neckFade * w, y);
    const blend = smoothstep(0, RIG.lensToJaw * w, d);
    dy = jaw * (atSeam + (lateral * vertical - atSeam) * blend);

    const lip = rig.lowerLipHeight(x);
    const band = lipBand(d, lip, 0.55 * w) * lipArch;
    const carry = 1 - smoothstep(lip, lip + w, d);
    const drop = pose.lowerLipDrop * RIG.lowerDrop * w;
    if (drop >= 0) {
      dy += drop * lens * carry;
    } else {
      // Tuck: the lip rolls up and in. Its inner edge may only use part of the existing opening,
      // so the two sides never cross.
      dy += Math.max(drop * 0.5, -0.7 * (pose.jawOpen * RIG.jawDrop * w + raise)) * lens * carry;
      dy += drop * band;
    }
    dy += (pose.lipRound * RIG.bulgeLower - pose.lipPress * RIG.pressLower) * w * band;
  } else {
    const atSeam = corner * (1 - lens);
    dy = jaw * atSeam * (1 - smoothstep(0, RIG.upperReach * w, d));

    const lip = rig.upperLipHeight(x);
    dy -= raise * lens * (1 - smoothstep(0.8 * lip, lip + 0.5 * w, d));
    const band = lipBand(d, lip, 0.55 * w) * lipArch;
    dy += (pose.lipPress * RIG.pressUpper - pose.lipRound * RIG.bulgeUpper) * w * band;
  }

  // Sideways motion is one continuous field for both sides, so it cannot open the seam.
  // Wide transitions keep beard and skin folds from smearing. Upwards there is only the short
  // distance to the nose, so the fade uses all of it.
  const sideways = 1 - smoothstep(0.95, 2.6, au);
  const upright = lower
    ? 1 - smoothstep(0.3 * w, 1.9 * w, d)
    : 1 - smoothstep(0.08 * w, seam - rig.protectY, d);
  const reach = sideways * upright;
  const stretch =
    (pose.lipSpread >= 0 ? RIG.spreadWide : RIG.spreadPucker) * pose.lipSpread -
    RIG.roundNarrow * pose.lipRound +
    0.02 * pose.lipPress;
  const lift = Math.max(0, pose.lipSpread) * RIG.cornerLift * w * Math.min(u * u, 1.3);
  dy -= lift * reach;

  const guard = smoothstep(rig.protectY, rig.protectY + 0.4 * w, y);
  out.dx = stretch * (x - rig.centerX) * reach;
  out.dy = dy * guard;
  return out;
}
