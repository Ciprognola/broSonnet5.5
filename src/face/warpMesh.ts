/**
 * A mesh over the whole portrait, built around the lip seam: every column has a row exactly on the
 * seam, once for the upper side and once for the lower side. At rest the two rows coincide and the
 * mesh draws the photograph unchanged; when the mouth opens they separate.
 */
import type { MouthPose } from '../speech/visemes';
import { displace, type MouthRig, type Offset } from './mouthRig';

export interface WarpMesh {
  /** Rest position of every vertex in image pixels: x0, y0, x1, y1, … */
  rest: Float32Array;
  /** 1 for vertices on the lower side of the seam. */
  lower: Uint8Array;
  indices: Uint32Array;
  /** Vertex indices of the two seam rows, for the columns that span the mouth. */
  upperSeam: Uint32Array;
  lowerSeam: Uint32Array;
}

function range(from: number, to: number, step: number): number[] {
  const count = Math.max(1, Math.ceil((to - from) / step));
  return Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
}

function columns(rig: MouthRig): number[] {
  const { centerX: c, halfWidth: w, imageWidth } = rig;
  const near0 = Math.max(0, c - 1.5 * w);
  const near1 = Math.min(imageWidth, c + 1.5 * w);
  const xs = [
    ...range(0, near0, 40),
    ...range(near0, near1, w / 36),
    ...range(near1, imageWidth, 40),
  ];
  // The opening profile is very steep right at the corners.
  for (const u of [0.88, 0.94, 0.97, 0.99, 1]) xs.push(c - u * w, c + u * w);
  xs.sort((a, b) => a - b);
  return xs.filter((x, i) => i === 0 || x - xs[i - 1] > 0.5);
}

/** Distances from the seam, dense where the lips are. */
const UPPER_NEAR = [...range(0, 96, 4), ...range(96, 220, 10).slice(1)];
const LOWER_NEAR = [...range(0, 112, 4), ...range(112, 460, 11).slice(1)];

export function buildWarpMesh(rig: MouthRig): WarpMesh {
  const xs = columns(rig);
  const rows = (x: number, lower: boolean): number[] => {
    const seam = rig.seamY(x);
    const near = lower ? LOWER_NEAR : UPPER_NEAR;
    const sign = lower ? 1 : -1;
    const ys = near.map((d) => seam + sign * d);
    const end = lower ? rig.imageHeight : 0;
    const farRows = lower ? 12 : 16;
    const from = ys[ys.length - 1];
    for (let i = 1; i <= farRows; i++) ys.push(from + ((end - from) * i) / farRows);
    return ys;
  };

  const upperRows = rows(xs[0], false).length;
  const lowerRows = rows(xs[0], true).length;
  const vertexCount = xs.length * (upperRows + lowerRows);
  const rest = new Float32Array(vertexCount * 2);
  const lower = new Uint8Array(vertexCount);
  const indices: number[] = [];
  const upperSeam: number[] = [];
  const lowerSeam: number[] = [];

  let vertex = 0;
  for (const side of [false, true]) {
    const base = vertex;
    const count = side ? lowerRows : upperRows;
    xs.forEach((x, column) => {
      const ys = rows(x, side);
      if (Math.abs(x - rig.centerX) <= rig.halfWidth + 0.25) {
        (side ? lowerSeam : upperSeam).push(vertex);
      }
      for (let row = 0; row < count; row++) {
        rest[vertex * 2] = x;
        rest[vertex * 2 + 1] = ys[row];
        lower[vertex] = side ? 1 : 0;
        vertex++;
      }
      if (column === 0) return;
      for (let row = 1; row < count; row++) {
        const a = base + (column - 1) * count + row - 1;
        const b = base + column * count + row - 1;
        // Same winding on both sides (rows run upwards above the seam and downwards below it).
        if (side) indices.push(a, b, a + 1, a + 1, b, b + 1);
        else indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    });
  }

  return {
    rest,
    lower,
    indices: new Uint32Array(indices),
    upperSeam: new Uint32Array(upperSeam),
    lowerSeam: new Uint32Array(lowerSeam),
  };
}

/** Writes the displaced position of every vertex into `out` (same layout as `mesh.rest`). */
export function deformMesh(rig: MouthRig, mesh: WarpMesh, pose: MouthPose, out: Float32Array): void {
  const offset: Offset = { dx: 0, dy: 0 };
  const { rest, lower } = mesh;
  for (let i = 0; i < lower.length; i++) {
    const x = rest[i * 2];
    const y = rest[i * 2 + 1];
    displace(rig, pose, x, y, lower[i] === 1, offset);
    out[i * 2] = x + offset.dx;
    out[i * 2 + 1] = y + offset.dy;
  }
}
