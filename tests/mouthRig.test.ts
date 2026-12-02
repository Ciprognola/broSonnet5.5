import { describe, expect, it } from 'vitest';
import { DEFAULT_LANDMARKS } from '../src/face/defaultLandmarks';
import { buildRig, displace } from '../src/face/mouthRig';
import { buildWarpMesh, deformMesh } from '../src/face/warpMesh';
import {
  clampPose,
  POSE_KEYS,
  POSE_RANGES,
  poseFromWeights,
  VISEME_IDS,
  VISEME_POSES,
  type MouthPose,
  type VisemeId,
} from '../src/speech/visemes';

const rig = buildRig(DEFAULT_LANDMARKS);
const mesh = buildWarpMesh(rig);
const { centerX, halfWidth, seamCenterY } = rig;

/** Deterministic pseudo-random numbers in [0, 1). */
function random(seed: number): () => number {
  return () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
}

const next = random(7);
/** Everything the speech side can ask for: the presets and any blend of two of them. */
const spoken: Array<[string, MouthPose]> = VISEME_IDS.flatMap((a) =>
  VISEME_IDS.map((b): [string, MouthPose] => [
    `${a}+${b}`,
    poseFromWeights(a === b ? { [a]: 1 } : { [a]: 0.5, [b]: 0.5 }),
  ]),
);
/** Everything the debug sliders can ask for: corners of the parameter box and points inside. */
const sliders: Array<[string, MouthPose]> = Array.from({ length: 120 }, (_, i) => {
  const pose = Object.fromEntries(
    POSE_KEYS.map((key) => {
      const [min, max] = POSE_RANGES[key];
      const t = i % 2 === 0 ? Math.round(next()) : next();
      return [key, min + (max - min) * t];
    }),
  );
  return [`sliders#${i}`, clampPose(pose)];
});

function deform(pose: MouthPose): Float32Array {
  const out = new Float32Array(mesh.rest.length);
  deformMesh(rig, mesh, pose, out);
  return out;
}

function areas(positions: Float32Array): Float64Array {
  const result = new Float64Array(mesh.indices.length / 3);
  for (let t = 0; t < result.length; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => mesh.indices[t * 3 + k] * 2);
    result[t] =
      (positions[b] - positions[a]) * (positions[c + 1] - positions[a + 1]) -
      (positions[c] - positions[a]) * (positions[b + 1] - positions[a + 1]);
  }
  return result;
}

const restAreas = areas(mesh.rest);

/** Smallest deformed/rest area over all triangles: negative means the surface folded over. */
function worstTriangle(pose: MouthPose): number {
  const deformed = areas(deform(pose));
  let worst = Infinity;
  for (let t = 0; t < restAreas.length; t++) {
    if (Math.abs(restAreas[t]) < 1e-3) continue;
    worst = Math.min(worst, deformed[t] / restAreas[t]);
  }
  return worst;
}

/** Height of the opening and width of the mouth, in image pixels. */
function opening(id: VisemeId) {
  const pose = VISEME_POSES[id];
  const upper = displace(rig, pose, centerX, seamCenterY, false);
  const lower = displace(rig, pose, centerX, seamCenterY, true);
  const corner = centerX + halfWidth;
  const right = corner + displace(rig, pose, corner, rig.seamY(corner), true).dx;
  return { height: lower.dy - upper.dy, halfWidth: right - centerX };
}

describe('warp mesh', () => {
  it('is wound consistently at rest', () => {
    const signs = new Set([...restAreas].filter((a) => Math.abs(a) > 1e-3).map(Math.sign));
    expect(signs.size).toBe(1);
  });

  it('reproduces the photograph exactly at rest', () => {
    expect(deform(VISEME_POSES.rest)).toEqual(mesh.rest);
  });

  it('never folds or collapses for anything speech can ask for', () => {
    for (const [name, pose] of spoken) expect(worstTriangle(pose), name).toBeGreaterThan(0.2);
  });

  it('never folds over, whatever the debug sliders are set to', () => {
    for (const [name, pose] of sliders) expect(worstTriangle(pose), name).toBeGreaterThan(0);
  });

  it('never moves the glasses, eyes, nose or upper face', () => {
    const { eyes, noseBase } = DEFAULT_LANDMARKS;
    const lowestEye = Math.max(...[eyes.left, eyes.right].flatMap((e) => e.lower.map((p) => p[1])));
    expect(rig.protectY).toBeGreaterThanOrEqual(noseBase[1]);
    expect(rig.protectY).toBeGreaterThan(lowestEye + 200);
    for (const [name, pose] of [...spoken, ...sliders]) {
      const out = deform(pose);
      let moved = 0;
      for (let i = 0; i < mesh.lower.length; i++) {
        if (mesh.rest[i * 2 + 1] > rig.protectY) continue;
        if (out[i * 2] !== mesh.rest[i * 2] || out[i * 2 + 1] !== mesh.rest[i * 2 + 1]) moved++;
      }
      expect(moved, name).toBe(0);
    }
  });

  it('keeps the picture border and the shoulders still', () => {
    for (const [name, pose] of sliders.slice(0, 40)) {
      const out = deform(pose);
      let moved = 0;
      for (let i = 0; i < mesh.lower.length; i++) {
        const x = mesh.rest[i * 2];
        const y = mesh.rest[i * 2 + 1];
        const border = x === 0 || x === rig.imageWidth || y === 0 || y === rig.imageHeight;
        const shoulders = y > 1880;
        if (!border && !shoulders) continue;
        moved += Math.hypot(out[i * 2] - x, out[i * 2 + 1] - y) > 0.01 ? 1 : 0;
      }
      expect(moved, name).toBe(0);
    }
  });

  it('cannot tear: past the mouth corners both sides of the cut move together', () => {
    for (const [name, pose] of [...spoken, ...sliders]) {
      for (let u = 1; u <= 3.2; u += 0.05) {
        for (const x of [centerX - u * halfWidth, centerX + u * halfWidth]) {
          const upper = displace(rig, pose, x, rig.seamY(x), false);
          const lower = displace(rig, pose, x, rig.seamY(x), true);
          expect(Math.abs(upper.dx - lower.dx), name).toBeLessThan(1e-9);
          expect(Math.abs(upper.dy - lower.dy), name).toBeLessThan(1e-9);
        }
      }
    }
  });

  it('never lets the lips pass through each other', () => {
    for (const [name, pose] of [...spoken, ...sliders]) {
      const out = deform(pose);
      for (let column = 0; column < mesh.upperSeam.length; column++) {
        const gap = out[mesh.lowerSeam[column] * 2 + 1] - out[mesh.upperSeam[column] * 2 + 1];
        expect(gap, name).toBeGreaterThan(-0.01);
      }
    }
  });
});

describe('viseme shapes', () => {
  const width = 2 * halfWidth;

  it('closes the lips for rest and MBP', () => {
    expect(opening('rest').height).toBe(0);
    expect(opening('MBP').height).toBeCloseTo(0, 6);
  });

  it('opens widest for AI, then O, and only slightly for etc', () => {
    expect(opening('AI').height).toBeGreaterThan(0.18 * width);
    expect(opening('O').height).toBeGreaterThan(0.12 * width);
    expect(opening('O').height).toBeLessThan(opening('AI').height);
    expect(opening('etc').height).toBeLessThan(opening('L').height);
  });

  it('pulls the corners in for O and UW and stretches them for E', () => {
    expect(opening('UW').halfWidth).toBeLessThan(0.8 * halfWidth);
    expect(opening('O').halfWidth).toBeLessThan(0.88 * halfWidth);
    expect(opening('E').halfWidth).toBeGreaterThan(1.05 * halfWidth);
  });

  it('presses the lips thinner for MBP', () => {
    const upperEdge = seamCenterY - rig.upperLipHeight(centerX);
    const lowerEdge = seamCenterY + rig.lowerLipHeight(centerX);
    expect(displace(rig, VISEME_POSES.MBP, centerX, upperEdge, false).dy).toBeGreaterThan(5);
    expect(displace(rig, VISEME_POSES.MBP, centerX, lowerEdge, true).dy).toBeLessThan(-8);
  });

  it('tucks the lower lip up for FV', () => {
    const lowerEdge = seamCenterY + rig.lowerLipHeight(centerX);
    expect(displace(rig, VISEME_POSES.FV, centerX, lowerEdge, true).dy).toBeLessThan(-5);
  });

  it('carries the chin and beard down with the jaw, and leaves the shirt alone', () => {
    const [chinX, chinY] = DEFAULT_LANDMARKS.chin;
    const jaw = displace(rig, VISEME_POSES.AI, centerX, seamCenterY, true).dy;
    expect(displace(rig, VISEME_POSES.AI, chinX, chinY + 50, true).dy).toBeGreaterThan(0.9 * jaw);
    expect(displace(rig, VISEME_POSES.AI, chinX, 1870, true).dy).toBe(0);
  });
});

describe('poseFromWeights', () => {
  it('mixes presets and treats missing weight as rest', () => {
    expect(poseFromWeights({ AI: 0.5 }).jawOpen).toBeCloseTo(VISEME_POSES.AI.jawOpen / 2);
    expect(poseFromWeights({})).toEqual(VISEME_POSES.rest);
  });

  it('normalises weights that add up to more than one', () => {
    expect(poseFromWeights({ AI: 2, E: 2 }).jawOpen).toBeCloseTo(
      (VISEME_POSES.AI.jawOpen + VISEME_POSES.E.jawOpen) / 2,
    );
  });

  it('clamps slider input to the allowed ranges', () => {
    const pose = clampPose({ jawOpen: 9, lipSpread: -9, lipRound: Number.NaN });
    expect(pose).toMatchObject({ jawOpen: 1, lipSpread: -1, lipRound: 0, tongue: 0 });
  });
});
