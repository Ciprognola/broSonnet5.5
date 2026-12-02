/**
 * Fallback for browsers without WebGL2. It uses the same rig as the mesh driver but only slides
 * vertical slices of the jaw down and fills the gap with a flat mouth, so it looks simpler.
 */
import { REST_POSE, type MouthPose } from '../../speech/visemes';
import type { FaceLandmarks } from '../landmarks';
import { buildRig, displace, RIG, type MouthRig } from '../mouthRig';
import type { DrawParams, MouthDriver, MouthFrame } from './MouthDriver';

const SLICE = 3; // image pixels

export class Canvas2DDriver implements MouthDriver {
  private rig: MouthRig;
  private pose: MouthPose = { ...REST_POSE };

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly image: CanvasImageSource,
    landmarks: FaceLandmarks,
  ) {
    this.rig = buildRig(landmarks);
  }

  setLandmarks(landmarks: FaceLandmarks): void {
    this.rig = buildRig(landmarks);
  }

  setPose({ pose }: MouthFrame): void {
    this.pose = { ...pose };
  }

  draw({ view, head }: DrawParams): void {
    const { ctx, image, rig } = this;
    const { imageWidth, imageHeight, centerX, halfWidth: w } = rig;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#d9d9d9';
    ctx.fillRect(0, 0, view.canvasWidth, view.canvasHeight);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.offsetX, view.offsetY);
    // Breathing only: rolling the whole photograph would swing the shoulders and expose its edges.
    ctx.translate(imageWidth / 2, imageHeight);
    ctx.scale(head.breath, head.breath);
    ctx.translate(-imageWidth / 2, -imageHeight);
    ctx.drawImage(image, 0, 0);

    for (let x = centerX - 2.4 * w; x < centerX + 2.4 * w; x += SLICE) {
      const mid = x + SLICE / 2;
      const seam = rig.seamY(mid);
      const drop = displace(rig, this.pose, mid, seam, true).dy;
      if (Math.abs(drop) < 0.5) continue;
      const end = rig.jawEdgeY(mid) + RIG.neckFade * w;
      ctx.drawImage(image, x, seam, SLICE + 1, end - seam, x, seam + drop, SLICE + 1, end - seam - drop);
    }
    this.drawOpening();
  }

  dispose(): void {}

  private drawOpening(): void {
    const { ctx, rig, pose } = this;
    const { centerX, halfWidth: w } = rig;
    const upper: Array<[number, number]> = [];
    const lower: Array<[number, number]> = [];
    let widest = 0;
    for (let u = -1; u <= 1.0001; u += 0.05) {
      const x = centerX + u * w;
      const seam = rig.seamY(x);
      const top = displace(rig, pose, x, seam, false);
      const bottom = displace(rig, pose, x, seam, true);
      // The slices below only move vertically, so the opening ignores sideways motion too.
      upper.push([x, seam + top.dy - 1]);
      lower.push([x, seam + bottom.dy + (bottom.dy - top.dy > 1.5 ? 2.5 : 1)]);
      widest = Math.max(widest, bottom.dy - top.dy);
    }
    if (widest < 1.5) return;
    ctx.save();
    ctx.beginPath();
    upper.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    for (let i = lower.length - 1; i >= 0; i--) ctx.lineTo(...lower[i]);
    ctx.closePath();
    ctx.fillStyle = '#2a0f0f';
    ctx.fill();
    ctx.clip();
    // Upper teeth, hidden when the lips are rounded.
    const depth = 0.074 * w * (1 - 0.85 * pose.lipRound);
    const shade = ctx.createLinearGradient(centerX - 0.65 * w, 0, centerX + 0.65 * w, 0);
    shade.addColorStop(0, 'rgba(185,172,155,0)');
    shade.addColorStop(0.5, 'rgb(190,177,160)');
    shade.addColorStop(1, 'rgba(185,172,155,0)');
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.ellipse(centerX, rig.seamCenterY - 0.12 * w, 0.65 * w, 0.12 * w + depth, 0, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();
  }
}
