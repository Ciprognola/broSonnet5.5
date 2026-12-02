/**
 * Blinking without extra art. As a lid comes down, the area it covers is filled with the skin just
 * below the same eye (same light, same lens tint), mirrored upwards, and the lash line of the open
 * eye rides on the lid's edge. Only pixels inside the lenses are touched, so the glasses stay put.
 */
import type { DrawParams } from './drivers/MouthDriver';
import { createProgram, PLACE_GLSL, setPlaceUniforms, type Program } from './gl';
import { yAt, type EyeLandmarks, type FaceLandmarks } from './landmarks';

export interface LidColumn {
  x: number;
  /** Lid lines of the open eye. */
  top: number;
  bottom: number;
  /** How far the lid travels in this column. */
  travel: number;
  /** Height of the lashes above the open lid line, which the moving lid has to cover. */
  reach: number;
  /** Distance below the lower lid line where clean skin starts (clear of the lower lashes). */
  clear: number;
}

const COLUMNS = 28;

export function lidColumns(eye: EyeLandmarks): LidColumn[] {
  const first = eye.upper[0][0];
  const last = eye.upper[eye.upper.length - 1][0];
  const width = last - first;
  return Array.from({ length: COLUMNS + 1 }, (_, i) => {
    const s = i / COLUMNS;
    const x = first + width * s;
    const top = yAt(eye.upper, x);
    const bottom = yAt(eye.lower, x);
    const arch = Math.sqrt(Math.max(0, Math.sin(Math.PI * s)));
    // The shut lid overlaps the lower lid line a little, most in the middle.
    const travel = Math.max(0, bottom - top) + 0.075 * width * arch;
    return { x, top, bottom, travel, reach: width * (0.03 + 0.065 * arch), clear: 0.11 * width };
  });
}

/** Floats per vertex: position, donor and lash texture rows, distances to the open and new lid. */
const STRIDE = 6;
const ROWS = 6;

/** Writes one eye's lid strip for a given closure into `out`. */
export function lidVertices(columns: LidColumn[], closure: number, out: Float32Array): void {
  let i = 0;
  for (const { x, top, bottom, travel, reach, clear } of columns) {
    const edge = top + travel * closure;
    for (const y of [top - 1.5 * reach, top - 0.5 * reach, (top + edge) / 2, edge, edge + 5, edge + 10]) {
      const donor = bottom + clear + 0.7 * Math.max(-6, edge - y);
      const lash = top + (y - edge);
      out.set([x, y, donor, lash, (y - top) / reach, y - edge], i);
      i += STRIDE;
    }
  }
}

function lidIndices(): Uint16Array {
  const indices: number[] = [];
  for (let c = 1; c <= COLUMNS; c++) {
    for (let r = 1; r < ROWS; r++) {
      const a = (c - 1) * ROWS + r - 1;
      const b = c * ROWS + r - 1;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  return new Uint16Array(indices);
}

const VERTEX = /* glsl */ `#version 300 es
${PLACE_GLSL}
in vec2 aPosition;
in vec2 aSource;    // texture y of the donor skin and of the lash line
in vec2 aLid;       // height over the open lid line (in lash reaches), pixels below the new edge
out vec2 vDonor;
out vec2 vLash;
out vec2 vLid;
void main() {
  vDonor = vec2(aPosition.x, aSource.x) / uImageSize;
  vLash = vec2(aPosition.x, aSource.y) / uImageSize;
  vLid = aLid;
  gl_Position = place(aPosition);
}`;

const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uTexture;
uniform vec2 uImageSize;
uniform float uClosure;
in vec2 vDonor;
in vec2 vLash;
in vec2 vLid;
out vec4 outColor;
void main() {
  float height = vLid.x;          // -1 at the top of the lashes, 0 on the open lid line
  float below = vLid.y;           // 0 on the moving lid edge
  vec3 skin = texture(uTexture, vDonor, 0.7).rgb;
  // Shaded under the brow, catching a little light where it curves over the eyeball.
  skin *= mix(0.84, 0.99, smoothstep(-0.8, 2.6, height));
  skin *= 1.0 + 0.07 * exp(-pow((below + 20.0) / 13.0, 2.0));
  // Never sample past the lid line: under it lies the eyeball.
  vec3 lashes = texture(uTexture, vec2(vLash.x, vLash.y - max(below - 0.5, 0.0) / uImageSize.y)).rgb;
  // Keep only how dark the lashes are, in the colour of skin: no wet highlights or eye white.
  vec3 luma = vec3(0.3, 0.59, 0.11);
  float shade = clamp(dot(lashes, luma) / max(dot(skin, luma), 0.01), 0.4, 0.97);
  lashes = skin * shade * vec3(1.0, 0.94, 0.9);
  float onEdge = smoothstep(-6.0, -1.5, below);
  vec3 color = mix(skin, lashes, onEdge);
  float shut = smoothstep(0.4, 0.95, uClosure);
  color *= 1.0 - 0.07 * shut * exp(-pow((below + 0.5) / 2.4, 2.0));
  float covering = smoothstep(-1.5, 0.35, height) * smoothstep(0.0, 0.22, uClosure);
  float alpha = mix(covering, smoothstep(-1.2, -0.6, height), onEdge)
              * (1.0 - smoothstep(1.5, 4.8, below));
  // On a shut eye the upper lashes hang over the edge: mirror the open eye's lashes downwards.
  vec3 hair = texture(uTexture, vec2(vLash.x, vLash.y - 2.0 * below / uImageSize.y)).rgb;
  float dark = clamp((0.5 - dot(hair, vec3(0.3, 0.59, 0.11))) * 3.5, 0.0, 1.0);
  float fringe = 0.75 * shut * dark * smoothstep(0.5, 2.0, below) * (1.0 - smoothstep(4.0, 9.5, below));
  float total = fringe + alpha * (1.0 - fringe);
  vec3 brown = vec3(0.16, 0.11, 0.08);
  outColor = vec4((brown * fringe + color * alpha * (1.0 - fringe)) / max(total, 0.001), total);
}`;

export class EyelidLayer {
  private readonly program: Program;
  private readonly array: WebGLVertexArrayObject;
  private readonly vertexBuffer: WebGLBuffer;
  private readonly indexBuffer: WebGLBuffer;
  private eyes: LidColumn[][] = [];
  private readonly vertices = new Float32Array((COLUMNS + 1) * ROWS * STRIDE);
  private readonly indices = lidIndices();
  private imageWidth = 1;
  private imageHeight = 1;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly texture: WebGLTexture,
    landmarks: FaceLandmarks,
  ) {
    this.program = createProgram(gl, VERTEX, FRAGMENT, ['aPosition', 'aSource', 'aLid']);
    this.array = gl.createVertexArray()!;
    gl.bindVertexArray(this.array);
    this.vertexBuffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.vertices.byteLength, gl.DYNAMIC_DRAW);
    [0, 2, 4].forEach((offset, location) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 2, gl.FLOAT, false, STRIDE * 4, offset * 4);
    });
    this.indexBuffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.setLandmarks(landmarks);
  }

  setLandmarks(landmarks: FaceLandmarks): void {
    this.eyes = [lidColumns(landmarks.eyes.left), lidColumns(landmarks.eyes.right)];
    this.imageWidth = landmarks.image.width;
    this.imageHeight = landmarks.image.height;
  }

  draw(closure: number, params: DrawParams): void {
    if (closure <= 0.001) return;
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.program.handle);
    setPlaceUniforms(gl, this.program, this.imageWidth, this.imageHeight, params);
    gl.uniform1i(this.program.uniform('uTexture'), 0);
    gl.uniform1f(this.program.uniform('uClosure'), closure);
    gl.bindVertexArray(this.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertexBuffer);
    for (const eye of this.eyes) {
      lidVertices(eye, closure, this.vertices);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vertices);
      gl.drawElements(gl.TRIANGLES, this.indices.length, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(null);
  }

  dispose(): void {
    this.gl.deleteVertexArray(this.array);
    this.gl.deleteBuffer(this.vertexBuffer);
    this.gl.deleteBuffer(this.indexBuffer);
    this.gl.deleteProgram(this.program.handle);
  }
}

/** The simpler blink of the Canvas2D fallback: stretch each column of lid skin down. */
export function drawEyelids2D(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  eyes: LidColumn[][],
  closure: number,
): void {
  if (closure <= 0.001) return;
  for (const columns of eyes) {
    for (let i = 1; i < columns.length; i++) {
      const left = columns[i - 1];
      const right = columns[i];
      const width = right.x - left.x;
      const reach = (left.reach + right.reach) / 2 + 4;
      const top = (left.top + right.top) / 2;
      const travel = ((left.travel + right.travel) / 2) * closure;
      ctx.drawImage(image, left.x, top - reach, width, reach, left.x, top - reach, width + 0.8, reach + travel);
    }
  }
}
