/** How image pixels land on the canvas. Shared by every layer and both renderers. */
export interface ViewTransform {
  /** Canvas pixels per image pixel. */
  scale: number;
  offsetX: number;
  offsetY: number;
  canvasWidth: number;
  canvasHeight: number;
}

/** Rigid movement of the head, plus breathing. Neutral values leave the photograph untouched. */
export interface HeadTransform {
  /** Roll in radians, about the base of the neck. */
  angle: number;
  /** Translation in image pixels. */
  dx: number;
  dy: number;
  /** Scale about the bottom centre of the picture; never below 1, so no edge shows. */
  breath: number;
}

export const NEUTRAL_HEAD: Readonly<HeadTransform> = Object.freeze({
  angle: 0,
  dx: 0,
  dy: 0,
  breath: 1,
});

/** Fits the whole picture in the canvas, centred and standing on the bottom edge. */
export function fitView(
  canvasWidth: number,
  canvasHeight: number,
  imageWidth: number,
  imageHeight: number,
): ViewTransform {
  const scale = Math.min(canvasWidth / imageWidth, canvasHeight / imageHeight);
  return {
    scale,
    offsetX: (canvasWidth - imageWidth * scale) / 2,
    offsetY: canvasHeight - imageHeight * scale,
    canvasWidth,
    canvasHeight,
  };
}
