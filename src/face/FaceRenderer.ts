/** Owns the canvas and the render loop, smooths the mouth and composites the face. */
import type { MouthPose, VisemeId, VisemeWeights } from '../speech/visemes';
import { Canvas2DDriver } from './drivers/Canvas2DDriver';
import type { DrawParams, MouthDriver, MouthFrame } from './drivers/MouthDriver';
import { MeshWarpDriver } from './drivers/MeshWarpDriver';
import { drawEyelids2D, EyelidLayer, lidColumns } from './eyelids';
import { createPortraitTexture } from './gl';
import { Idle } from './idle';
import type { FaceLandmarks, Point } from './landmarks';
import { dominantViseme, MouthMotion } from './mouthMotion';
import { fitView, type HeadTransform, type ViewTransform } from './view';

export type RendererKind = 'webgl2' | 'canvas2d';

export interface RendererState {
  renderer: RendererKind;
  fps: number;
  /** The smoothed mouth as it is drawn. */
  pose: MouthPose;
  viseme: VisemeId;
  /** Eyelid closure, 0 open … 1 shut. */
  blink: number;
  head: HeadTransform;
}

export interface FaceRendererOptions {
  /** Force a backend. By default WebGL2 is used when available. */
  renderer?: 'auto' | RendererKind;
  /** Called at the start of every frame with the time in seconds, before anything is smoothed. */
  beforeFrame?: (now: number) => void;
}

export class FaceRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly kind: RendererKind;
  private driver!: MouthDriver;
  private clear: () => void = () => {};
  private drawBlink: (closure: number, params: DrawParams) => void = () => {};
  private updateEyes: (landmarks: FaceLandmarks) => void = () => {};
  private readonly motion = new MouthMotion();
  private readonly idle = new Idle();
  private idleFrame = this.idle.step(0);
  private heldBlink: number | null = null;
  private readonly observer: ResizeObserver;
  private view: ViewTransform;
  private frame: MouthFrame;
  private request = 0;
  private lastTime = 0;
  private frameTime = 1 / 60;
  private lost = false;

  constructor(
    private readonly container: HTMLElement,
    private readonly image: HTMLImageElement,
    private landmarks: FaceLandmarks,
    private readonly options: FaceRendererOptions = {},
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'display:block;width:100%;height:100%';
    const wanted = options.renderer ?? 'auto';
    const gl =
      wanted === 'canvas2d'
        ? null
        : this.canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (gl) {
      this.kind = 'webgl2';
      this.setUpWebGL(gl);
    } else {
      if (wanted === 'webgl2') throw new Error('WebGL2 is not available');
      const ctx = this.canvas.getContext('2d');
      if (!ctx) throw new Error('This browser cannot draw on a canvas');
      this.kind = 'canvas2d';
      this.driver = new Canvas2DDriver(ctx, image, landmarks);
      this.updateEyes = ({ eyes }) => {
        const columns = [lidColumns(eyes.left), lidColumns(eyes.right)];
        // The driver leaves the picture transform in place for the lids to follow.
        this.drawBlink = (closure) => drawEyelids2D(ctx, image, columns, closure);
      };
      this.updateEyes(landmarks);
    }
    this.frame = this.motion.step(0);
    this.view = fitView(1, 1, image.naturalWidth, image.naturalHeight);
    container.append(this.canvas);
    this.observer = new ResizeObserver(() => {
      this.resize();
      this.render();
    });
    this.observer.observe(container);
    this.resize();
    this.render();
    this.request = requestAnimationFrame(this.tick);
  }

  setVisemes(weights: VisemeWeights): void {
    this.motion.setVisemes(weights);
  }

  setPose(pose: MouthPose): void {
    this.motion.setPose(pose);
  }

  setLandmarks(landmarks: FaceLandmarks): void {
    this.landmarks = landmarks;
    this.driver.setLandmarks(landmarks);
    this.updateEyes(landmarks);
  }

  /** Blinking, breathing and head movement on or off. */
  setIdle(enabled: boolean): void {
    this.idle.setEnabled(enabled);
  }

  blink(): void {
    this.idle.blink();
  }

  /** Freeze the eyelids at a closure, or `null` to let them blink again. */
  holdBlink(closure: number | null): void {
    this.heldBlink = closure;
  }

  state(): RendererState {
    return {
      renderer: this.kind,
      fps: 1 / this.frameTime,
      pose: { ...this.frame.pose },
      viseme: dominantViseme(this.frame.weights),
      blink: this.heldBlink ?? this.idleFrame.blink,
      head: { ...this.idleFrame.head },
    };
  }

  /** Image pixels to CSS pixels inside the container, ignoring head movement. */
  imageToContainer([x, y]: Point): Point {
    const ratio = this.canvas.width / Math.max(1, this.canvas.clientWidth);
    return [
      (x * this.view.scale + this.view.offsetX) / ratio,
      (y * this.view.scale + this.view.offsetY) / ratio,
    ];
  }

  destroy(): void {
    cancelAnimationFrame(this.request);
    this.observer.disconnect();
    this.driver.dispose();
    this.canvas.remove();
  }

  private setUpWebGL(gl: WebGL2RenderingContext): void {
    const create = () => {
      const texture = createPortraitTexture(gl, this.image);
      this.driver = new MeshWarpDriver(gl, texture, this.landmarks);
      const eyelids = new EyelidLayer(gl, texture, this.landmarks);
      this.drawBlink = (closure, params) => eyelids.draw(closure, params);
      this.updateEyes = (landmarks) => eyelids.setLandmarks(landmarks);
    };
    create();
    this.clear = () => {
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0.851, 0.851, 0.851, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    };
    // Browsers may take the GPU away (sleep, driver reset); rebuild when it comes back.
    this.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.lost = true;
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      create();
      this.lost = false;
    });
  }

  private readonly tick = (timestamp: number): void => {
    this.request = requestAnimationFrame(this.tick);
    const now = timestamp / 1000;
    const dt = this.lastTime ? Math.min(0.1, Math.max(0, now - this.lastTime)) : 1 / 60;
    this.lastTime = now;
    if (dt > 0) this.frameTime += (dt - this.frameTime) * 0.05;
    this.options.beforeFrame?.(now);
    this.frame = this.motion.step(dt);
    this.idleFrame = this.idle.step(dt, this.frame.pose.jawOpen);
    this.resize();
    this.render();
  };

  /** Matches the backing store to the container and the screen's pixel density. */
  private resize(): void {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(this.container.clientWidth * ratio));
    const height = Math.max(1, Math.round(this.container.clientHeight * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.view = fitView(width, height, this.image.naturalWidth, this.image.naturalHeight);
  }

  private render(): void {
    if (this.lost) return;
    this.clear();
    this.driver.setPose(this.frame);
    const params = { view: this.view, head: this.idleFrame.head };
    this.driver.draw(params);
    this.drawBlink(this.heldBlink ?? this.idleFrame.blink, params);
  }
}
