// Runs inside headless Chrome, started by tools/detect-landmarks.mjs. One-time dev step: no ML ever
// runs in the shipped module.
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

const PORTRAIT = '/assets/source/bromita_1.png';

// MediaPipe Face Mesh vertex indices. Every list runs from image-left to image-right.
const GROUPS = {
  upperOuter: [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291],
  lowerOuter: [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291],
  upperInner: [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308],
  lowerInner: [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308],
  jaw: [
    234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361,
    323, 454,
  ],
  leftEyeUpper: [33, 246, 161, 160, 159, 158, 157, 173, 133],
  leftEyeLower: [33, 7, 163, 144, 145, 153, 154, 155, 133],
  rightEyeUpper: [362, 398, 384, 385, 386, 387, 388, 466, 263],
  rightEyeLower: [362, 382, 381, 380, 374, 373, 390, 249, 263],
};
const NOSE_BASE = 2;
const CHIN = 152;
const SEAM_POINTS = 21;
const SEAM_SEARCH = 14; // px above and below the model's estimate

const round = (v) => Math.round(v * 10) / 10;

/** Linear interpolation of y along a left-to-right polyline. */
function yAt(line, x) {
  if (x <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i++) {
    const [x1, y1] = line[i];
    const [x0, y0] = line[i - 1];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0 || 1);
  }
  return line[line.length - 1][1];
}

/**
 * The face mesh is only accurate to a few pixels, but the mouth must be cut exactly between the
 * lips. In a closed mouth that is the darkest line, so look for it in the pixels.
 */
function refineSeam(ctx, estimate, x0, x1) {
  const luminance = (x, y) => {
    const d = ctx.getImageData(x - 2, y, 5, 1).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    return sum / 5;
  };
  const raw = [];
  for (let i = 0; i < SEAM_POINTS; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / (SEAM_POINTS - 1));
    const guess = Math.round(yAt(estimate, x));
    let best = guess;
    let bestScore = Infinity;
    for (let y = guess - SEAM_SEARCH; y <= guess + SEAM_SEARCH; y++) {
      // A small distance penalty keeps the search from jumping to a beard shadow near the corners.
      const score = luminance(x, y) + Math.abs(y - guess) * 1.2;
      if (score < bestScore) {
        bestScore = score;
        best = y;
      }
    }
    const a = luminance(x, best - 1);
    const b = luminance(x, best);
    const c = luminance(x, best + 1);
    const curve = a - 2 * b + c;
    const shift = curve > 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / curve)) : 0;
    raw.push([x, best + shift]);
  }
  const median = raw.map(([x], i) => {
    const near = raw
      .slice(Math.max(0, i - 2), i + 3)
      .map((p) => p[1])
      .sort((p, q) => p - q);
    return [x, near[Math.floor(near.length / 2)]];
  });
  return median.map(([x, y], i) => {
    const prev = median[Math.max(0, i - 1)][1];
    const next = median[Math.min(median.length - 1, i + 1)][1];
    return [x, round((prev + 2 * y + next) / 4)];
  });
}

async function run() {
  const image = new Image();
  image.src = PORTRAIT;
  await image.decode();
  const { naturalWidth: width, naturalHeight: height } = image;

  const fileset = await FilesetResolver.forVisionTasks('/node_modules/@mediapipe/tasks-vision/wasm');
  const landmarker = await FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: '/build/models/face_landmarker.task', delegate: 'CPU' },
    runningMode: 'IMAGE',
    numFaces: 1,
  });
  const result = landmarker.detect(image);
  if (result.faceLandmarks.length !== 1) {
    throw new Error(`Expected exactly one face, found ${result.faceLandmarks.length}`);
  }
  const mesh = result.faceLandmarks[0];
  const point = (index) => [round(mesh[index].x * width), round(mesh[index].y * height)];
  const group = Object.fromEntries(
    Object.entries(GROUPS).map(([name, indices]) => [name, indices.map(point)]),
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);

  // The visible corners are the outer-lip corners; the inner ones stop short of them.
  const cornerLeft = group.upperOuter[0];
  const cornerRight = group.upperOuter[group.upperOuter.length - 1];
  const inner = group.upperInner.map(([x, y], i) => [
    (x + group.lowerInner[i][0]) / 2,
    (y + group.lowerInner[i][1]) / 2,
  ]);
  const estimate = [cornerLeft, ...inner.slice(1, -1), cornerRight];
  const seam = refineSeam(ctx, estimate, cornerLeft[0], cornerRight[0]);

  return {
    version: 1,
    image: { file: PORTRAIT.slice(1), width, height },
    source: 'MediaPipe Face Landmarker (tasks-vision); lip seam refined from image pixels',
    mouth: { seam, upperOuter: group.upperOuter, lowerOuter: group.lowerOuter },
    jaw: group.jaw,
    chin: point(CHIN),
    noseBase: point(NOSE_BASE),
    eyes: {
      left: { upper: group.leftEyeUpper, lower: group.leftEyeLower },
      right: { upper: group.rightEyeUpper, lower: group.rightEyeLower },
    },
  };
}

run().then(
  (landmarks) => (window.__landmarks = landmarks),
  (error) => (window.__error = String(error?.stack ?? error)),
);
