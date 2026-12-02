/** Small WebGL2 helpers shared by the face layers. */
import type { DrawParams } from './drivers/MouthDriver';

/**
 * Vertex helper: takes a point in image pixels, applies head movement and breathing, and returns
 * clip space. Head movement fades out towards the picture borders and below the neck, so the
 * shoulders stay put and no edge of the photograph is ever pulled into view.
 */
export const PLACE_GLSL = /* glsl */ `
uniform vec2 uImageSize;
uniform vec3 uView;     // scale, offset x, offset y (canvas pixels)
uniform vec2 uCanvas;
uniform vec4 uHead;     // roll (radians), shift x, shift y (image pixels), breathing scale

vec4 place(vec2 p) {
  vec2 n = p / uImageSize;
  float w = (1.0 - smoothstep(0.775, 0.955, n.y)) * smoothstep(0.0, 0.07, n.y)
          * smoothstep(0.0, 0.21, n.x) * smoothstep(0.0, 0.21, 1.0 - n.x);
  float a = uHead.x * w;
  vec2 pivot = uImageSize * vec2(0.5, 0.84);
  vec2 q = p - pivot;
  q = vec2(cos(a) * q.x - sin(a) * q.y, sin(a) * q.x + cos(a) * q.y) + pivot + uHead.yz * w;
  vec2 anchor = uImageSize * vec2(0.5, 1.0);
  q = anchor + (q - anchor) * uHead.w;
  vec2 s = q * uView.x + uView.yz;
  return vec4(s.x / uCanvas.x * 2.0 - 1.0, 1.0 - s.y / uCanvas.y * 2.0, 0.0, 1.0);
}
`;

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    throw new Error(`Shader did not compile: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

export interface Program {
  handle: WebGLProgram;
  uniform(name: string): WebGLUniformLocation | null;
}

export function createProgram(
  gl: WebGL2RenderingContext,
  vertex: string,
  fragment: string,
  attributes: string[],
): Program {
  const handle = gl.createProgram()!;
  const vs = compile(gl, gl.VERTEX_SHADER, vertex);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
  gl.attachShader(handle, vs);
  gl.attachShader(handle, fs);
  attributes.forEach((name, location) => gl.bindAttribLocation(handle, location, name));
  gl.linkProgram(handle);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(`Shader program did not link: ${gl.getProgramInfoLog(handle)}`);
  }
  const cache = new Map<string, WebGLUniformLocation | null>();
  return {
    handle,
    uniform(name) {
      if (!cache.has(name)) cache.set(name, gl.getUniformLocation(handle, name));
      return cache.get(name)!;
    },
  };
}

export function setPlaceUniforms(
  gl: WebGL2RenderingContext,
  program: Program,
  imageWidth: number,
  imageHeight: number,
  { view, head }: DrawParams,
): void {
  gl.uniform2f(program.uniform('uImageSize'), imageWidth, imageHeight);
  gl.uniform3f(program.uniform('uView'), view.scale, view.offsetX, view.offsetY);
  gl.uniform2f(program.uniform('uCanvas'), view.canvasWidth, view.canvasHeight);
  gl.uniform4f(program.uniform('uHead'), head.angle, head.dx, head.dy, head.breath);
}

/** Uploads the portrait once, with mipmaps so the beard does not shimmer when shown small. */
export function createPortraitTexture(
  gl: WebGL2RenderingContext,
  image: TexImageSource,
): WebGLTexture {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}
