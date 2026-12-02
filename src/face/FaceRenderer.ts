/** Owns the canvas and the GL context, and draws the face on demand. */
import { REST_POSE, type MouthPose } from '../speech/visemes';
import type { MouthDriver } from './drivers/MouthDriver';
import { MeshWarpDriver } from './drivers/MeshWarpDriver';
import { createPortraitTexture } from './gl';
import type { FaceLandmarks, Point } from './landmarks';
import { fitView, NEUTRAL_HEAD, type ViewTransform } from './view';

export class FaceRenderer {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly driver: MouthDriver;
  private readonly observer: ResizeObserver;
  private view: ViewTransform;

  constructor(
    private readonly container: HTMLElement,
    private readonly image: HTMLImageElement,
    landmarks: FaceLandmarks,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'display:block;width:100%;height:100%';
    const gl = this.canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.driver = new MeshWarpDriver(gl, createPortraitTexture(gl, image), landmarks);
    this.view = fitView(1, 1, image.naturalWidth, image.naturalHeight);
    container.append(this.canvas);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.driver.setPose({ pose: { ...REST_POSE }, weights: {} });
    this.resize();
  }

  setPose(pose: MouthPose): void {
    this.driver.setPose({ pose, weights: {} });
    this.render();
  }

  setLandmarks(landmarks: FaceLandmarks): void {
    this.driver.setLandmarks(landmarks);
    this.render();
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
    this.observer.disconnect();
    this.driver.dispose();
    this.canvas.remove();
  }

  private resize(): void {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(this.container.clientWidth * ratio));
    const height = Math.max(1, Math.round(this.container.clientHeight * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.view = fitView(width, height, this.image.naturalWidth, this.image.naturalHeight);
    this.render();
  }

  private render(): void {
    const { gl } = this;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0.851, 0.851, 0.851, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.driver.draw({ view: this.view, head: NEUTRAL_HEAD });
  }
}
