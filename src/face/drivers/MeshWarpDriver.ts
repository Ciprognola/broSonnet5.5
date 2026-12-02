/**
 * Mouth driver that needs nothing but the base portrait: it warps the photograph around the lips
 * and jaw, and paints the inside of the mouth in the gap.
 */
import { POSE_KEYS, REST_POSE, type MouthPose } from '../../speech/visemes';
import { createProgram, setPlaceUniforms, type Program } from '../gl';
import type { FaceLandmarks } from '../landmarks';
import { buildRig, RIG, type MouthRig } from '../mouthRig';
import { buildWarpMesh, deformMesh, type WarpMesh } from '../warpMesh';
import type { DrawParams, MouthDriver, MouthFrame } from './MouthDriver';
import { FACE_FRAGMENT, FACE_VERTEX, INTERIOR_FRAGMENT, INTERIOR_VERTEX } from './mouthShaders';

/** Floats per interior vertex: position, lip edges, rest column. */
const STRIDE = 6;

interface Geometry {
  rig: MouthRig;
  mesh: WarpMesh;
  positions: Float32Array;
  interior: Float32Array;
  faceArray: WebGLVertexArrayObject;
  interiorArray: WebGLVertexArrayObject;
  positionBuffer: WebGLBuffer;
  interiorBuffer: WebGLBuffer;
  buffers: WebGLBuffer[];
}

export class MeshWarpDriver implements MouthDriver {
  private readonly face: Program;
  private readonly inside: Program;
  private geometry: Geometry;
  private pose: MouthPose = { ...REST_POSE };
  private dirty = true;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly texture: WebGLTexture,
    landmarks: FaceLandmarks,
  ) {
    this.face = createProgram(gl, FACE_VERTEX, FACE_FRAGMENT, ['aPosition', 'aRest']);
    this.inside = createProgram(gl, INTERIOR_VERTEX, INTERIOR_FRAGMENT, [
      'aPosition',
      'aEdges',
      'aRest',
    ]);
    this.geometry = this.createGeometry(landmarks);
  }

  setLandmarks(landmarks: FaceLandmarks): void {
    this.disposeGeometry();
    this.geometry = this.createGeometry(landmarks);
    this.dirty = true;
  }

  setPose({ pose }: MouthFrame): void {
    if (POSE_KEYS.every((key) => Math.abs(pose[key] - this.pose[key]) < 5e-4)) return;
    this.pose = { ...pose };
    this.dirty = true;
  }

  draw(params: DrawParams): void {
    const { gl, geometry } = this;
    if (this.dirty) this.deform();
    const { rig, mesh } = geometry;

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);

    gl.disable(gl.BLEND);
    gl.useProgram(this.face.handle);
    setPlaceUniforms(gl, this.face, rig.imageWidth, rig.imageHeight, params);
    gl.uniform1i(this.face.uniform('uTexture'), 0);
    gl.bindVertexArray(geometry.faceArray);
    gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0);

    const { jawOpen, tongue, lipPress, lipRound, lowerLipDrop } = this.pose;
    const w = rig.halfWidth;
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.inside.handle);
    setPlaceUniforms(gl, this.inside, rig.imageWidth, rig.imageHeight, params);
    gl.uniform1i(this.inside.uniform('uTexture'), 0);
    gl.uniform3f(this.inside.uniform('uMouth'), rig.centerX, w, rig.seamCenterY);
    gl.uniform4f(
      this.inside.uniform('uShape'),
      jawOpen * RIG.jawDrop * w,
      tongue,
      lipPress,
      Math.max(0, -lowerLipDrop),
    );
    // A lip pulled down shows more of the lower teeth; a tucked lip hides them.
    const lowerTeeth =
      w * (lowerLipDrop >= 0 ? 0.03 + 0.065 * lowerLipDrop : 0.03 * (1 + lowerLipDrop));
    // Rounded lips close in front of both rows.
    const showing = 1 - 0.85 * lipRound;
    gl.uniform2f(this.inside.uniform('uTeeth'), 0.074 * w * showing, lowerTeeth * showing);
    gl.bindVertexArray(geometry.interiorArray);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, geometry.interior.length / STRIDE);
    gl.bindVertexArray(null);
  }

  dispose(): void {
    this.disposeGeometry();
    this.gl.deleteProgram(this.face.handle);
    this.gl.deleteProgram(this.inside.handle);
  }

  private deform(): void {
    const { gl } = this;
    const { rig, mesh, positions, interior } = this.geometry;
    deformMesh(rig, mesh, this.pose, positions);

    // Room around the lips for the soft edge and for teeth resting on the lower lip.
    const pad = 0.25 * rig.halfWidth;
    for (let column = 0; column < mesh.upperSeam.length; column++) {
      const upper = mesh.upperSeam[column] * 2;
      const lower = mesh.lowerSeam[column] * 2;
      const x = positions[upper];
      const top = positions[upper + 1];
      const bottom = positions[lower + 1];
      const restX = mesh.rest[upper];
      const restY = mesh.rest[upper + 1];
      interior.set(
        [x, top - pad, top, bottom, restX, restY, x, bottom + pad, top, bottom, restX, restY],
        column * 2 * STRIDE,
      );
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.geometry.positionBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.geometry.interiorBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, interior);
    this.dirty = false;
  }

  private createGeometry(landmarks: FaceLandmarks): Geometry {
    const { gl } = this;
    const rig = buildRig(landmarks);
    const mesh = buildWarpMesh(rig);
    const positions = new Float32Array(mesh.rest);
    const interior = new Float32Array(mesh.upperSeam.length * 2 * STRIDE);
    const buffers: WebGLBuffer[] = [];
    const buffer = (target: number, data: AllowSharedBufferSource, usage: number) => {
      const handle = gl.createBuffer()!;
      gl.bindBuffer(target, handle);
      gl.bufferData(target, data, usage);
      buffers.push(handle);
      return handle;
    };
    const attribute = (location: number, size: number, stride: number, offset: number) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
    };

    const faceArray = gl.createVertexArray()!;
    gl.bindVertexArray(faceArray);
    const positionBuffer = buffer(gl.ARRAY_BUFFER, positions, gl.DYNAMIC_DRAW);
    attribute(0, 2, 2, 0);
    buffer(gl.ARRAY_BUFFER, mesh.rest, gl.STATIC_DRAW);
    attribute(1, 2, 2, 0);
    buffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

    const interiorArray = gl.createVertexArray()!;
    gl.bindVertexArray(interiorArray);
    const interiorBuffer = buffer(gl.ARRAY_BUFFER, interior, gl.DYNAMIC_DRAW);
    attribute(0, 2, STRIDE, 0);
    attribute(1, 2, STRIDE, 2);
    attribute(2, 2, STRIDE, 4);
    gl.bindVertexArray(null);

    return {
      rig,
      mesh,
      positions,
      interior,
      faceArray,
      interiorArray,
      positionBuffer,
      interiorBuffer,
      buffers,
    };
  }

  private disposeGeometry(): void {
    const { gl, geometry } = this;
    gl.deleteVertexArray(geometry.faceArray);
    gl.deleteVertexArray(geometry.interiorArray);
    for (const handle of geometry.buffers) gl.deleteBuffer(handle);
  }
}
