/**
 * Critically damped spring: moves to the target as fast as possible without overshooting. Uses the
 * exact solution of the motion, so it is stable at any frame rate.
 */
export class Spring {
  value: number;
  velocity = 0;

  constructor(value = 0) {
    this.value = value;
  }

  /** `stiffness` is the natural frequency in rad/s; 95 % of a step takes about 4.7 / stiffness. */
  step(target: number, stiffness: number, dt: number): number {
    const offset = this.value - target;
    const decay = Math.exp(-stiffness * dt);
    const carried = (this.velocity + stiffness * offset) * dt;
    this.velocity = (this.velocity - stiffness * carried) * decay;
    this.value = target + (offset + carried) * decay;
    // Settle exactly, so a resting mouth reproduces the photograph to the pixel.
    if (Math.abs(this.value - target) < 1e-4 && Math.abs(this.velocity) < 1e-2) {
      this.value = target;
      this.velocity = 0;
    }
    return this.value;
  }
}
