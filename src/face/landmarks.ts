/** Face points of the base portrait, in image pixels. Produced once by `npm run landmarks`. */
export type Point = [number, number];

export interface EyeLandmarks {
  /** Upper lid line, image-left to image-right. */
  upper: Point[];
  /** Lower lid line, image-left to image-right. */
  lower: Point[];
}

export interface FaceLandmarks {
  version: 1;
  image: { file: string; width: number; height: number };
  source: string;
  mouth: {
    /** Where the lips touch, corner to corner. The warp mesh is cut along this line. */
    seam: Point[];
    upperOuter: Point[];
    lowerOuter: Point[];
  };
  /** Face outline from the image-left ear, under the chin, to the image-right ear. */
  jaw: Point[];
  chin: Point;
  noseBase: Point;
  /** `left` and `right` are as seen in the image. */
  eyes: { left: EyeLandmarks; right: EyeLandmarks };
}

function fail(message: string): never {
  throw new Error(`Invalid face landmarks: ${message}`);
}

function checkPoint(value: unknown, name: string, width: number, height: number): void {
  if (!Array.isArray(value) || value.length !== 2) fail(`${name} must be an [x, y] pair`);
  const [x, y] = value as unknown[];
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x + y)) {
    fail(`${name} must contain numbers`);
  }
  if (x < 0 || y < 0 || x > width || y > height) fail(`${name} is outside the image`);
}

function checkLine(
  value: unknown,
  name: string,
  width: number,
  height: number,
  leftToRight: boolean,
): void {
  if (!Array.isArray(value) || value.length < 3) fail(`${name} needs at least 3 points`);
  value.forEach((point, i) => checkPoint(point, `${name}[${i}]`, width, height));
  if (!leftToRight) return;
  const line = value as Point[];
  for (let i = 1; i < line.length; i++) {
    if (line[i][0] <= line[i - 1][0]) fail(`${name} must run from left to right (point ${i})`);
  }
}

/** Validates untrusted JSON and returns it as landmarks. Throws with a readable message. */
export function parseLandmarks(data: unknown): FaceLandmarks {
  const value = data as FaceLandmarks;
  if (!value || typeof value !== 'object') fail('not an object');
  if (value.version !== 1) fail('unsupported version');
  const { width, height } = value.image ?? {};
  if (!(width > 0) || !(height > 0)) fail('image size is missing');
  if (!value.mouth || !value.eyes?.left || !value.eyes?.right) fail('mouth or eyes are missing');
  checkLine(value.mouth.seam, 'mouth.seam', width, height, true);
  checkLine(value.mouth.upperOuter, 'mouth.upperOuter', width, height, true);
  checkLine(value.mouth.lowerOuter, 'mouth.lowerOuter', width, height, true);
  checkLine(value.jaw, 'jaw', width, height, true);
  checkPoint(value.chin, 'chin', width, height);
  checkPoint(value.noseBase, 'noseBase', width, height);
  for (const side of ['left', 'right'] as const) {
    checkLine(value.eyes[side].upper, `eyes.${side}.upper`, width, height, true);
    checkLine(value.eyes[side].lower, `eyes.${side}.lower`, width, height, true);
  }
  const seam = value.mouth.seam;
  if (value.noseBase[1] >= Math.min(...seam.map((p) => p[1]))) fail('noseBase must be above the lips');
  return value;
}

/** JSON with one line per point, so committed files stay readable and diff well. */
export function formatLandmarks(landmarks: FaceLandmarks): string {
  return (
    JSON.stringify(landmarks, null, 2).replace(
      /\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g,
      '[$1, $2]',
    ) + '\n'
  );
}

export async function loadLandmarks(url: string): Promise<FaceLandmarks> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load landmarks from ${url}: HTTP ${response.status}`);
  return parseLandmarks(await response.json());
}

/** y of a left-to-right polyline at x, holding the end values outside its span. */
export function yAt(line: readonly Point[], x: number): number {
  const last = line.length - 1;
  if (x <= line[0][0]) return line[0][1];
  if (x >= line[last][0]) return line[last][1];
  let i = 1;
  while (line[i][0] < x) i++;
  const [x0, y0] = line[i - 1];
  const [x1, y1] = line[i];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}
