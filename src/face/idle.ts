/**
 * Idle life: blinking, breathing and a barely visible head sway, plus a little head movement that
 * follows the energy of speech. No DOM or timers, and the randomness is injectable.
 */
import { Spring } from './spring';
import type { HeadTransform } from './view';

export const BLINK = {
  closing: 0.05,
  closed: 0.02,
  opening: 0.07,
  minGap: 2,
  maxGap: 6,
  doubleChance: 0.15,
  doubleGap: 0.09,
} as const;
export const BLINK_SECONDS = BLINK.closing + BLINK.closed + BLINK.opening;

const DEGREE = Math.PI / 180;
export const MOTION = {
  breathPeriod: 4.2,
  /** Peak enlargement while breathing in (0.35 %). */
  breathDepth: 0.0035,
  /** Largest idle roll and the extra roll while speaking; together under one degree. */
  swayAngle: 0.55 * DEGREE,
  speechAngle: 0.35 * DEGREE,
  /** Image pixels, on the 2048 px portrait. */
  swayX: 3.5,
  swayY: 2,
  nod: 9,
} as const;

/** Eyelid closure (0 open … 1 shut) at `t` seconds after a blink starts. */
export function blinkCurve(t: number): number {
  if (t <= 0 || t >= BLINK_SECONDS) return 0;
  if (t < BLINK.closing) {
    const x = t / BLINK.closing;
    return x * x * (3 - 2 * x);
  }
  if (t < BLINK.closing + BLINK.closed) return 1;
  const x = (t - BLINK.closing - BLINK.closed) / BLINK.opening;
  return 1 - x * x * (3 - 2 * x);
}

export interface IdleFrame {
  /** Eyelid closure, 0 open … 1 shut. */
  blink: number;
  head: HeadTransform;
}

export class Idle {
  private time = 0;
  private enabled = true;
  /** Fades idle movement in and out, so switching it never makes the head jump. */
  private readonly amount = new Spring(1);
  private readonly energy = new Spring(0);
  private blinkStart: number;
  private doubled = false;

  constructor(private readonly random: () => number = Math.random) {
    this.blinkStart = this.gap();
  }

  setEnabled(enabled: boolean): void {
    if (enabled && !this.enabled) {
      this.blinkStart = this.time + this.gap();
      this.doubled = false;
    }
    this.enabled = enabled;
  }

  /** Blink now. */
  blink(): void {
    this.blinkStart = this.time;
    this.doubled = true;
  }

  /** `speech` is how energetically the mouth is moving, 0 … 1. */
  step(dt: number, speech = 0): IdleFrame {
    this.time += dt;
    const t = this.time;
    const amount = this.amount.step(this.enabled ? 1 : 0, 6, dt);
    const energy = this.energy.step(Math.min(1, Math.max(0, speech)), 9, dt);

    let blink = blinkCurve(t - this.blinkStart);
    if (t - this.blinkStart >= BLINK_SECONDS) {
      if (!this.doubled && this.random() < BLINK.doubleChance) {
        this.blinkStart = t + BLINK.doubleGap;
        this.doubled = true;
      } else {
        this.blinkStart = this.enabled ? t + this.gap() : Infinity;
        this.doubled = false;
      }
      blink = 0;
    }

    const wave = (period: number, phase = 0) => Math.sin((2 * Math.PI * t) / period + phase);
    const breath = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / MOTION.breathPeriod);
    const angle =
      MOTION.swayAngle * (0.65 * wave(11.3) + 0.35 * wave(6.7, 1.3)) +
      MOTION.speechAngle * energy * wave(2.9, 0.4);
    return {
      blink,
      head: {
        angle: angle * amount,
        dx: MOTION.swayX * (0.6 * wave(8.9, 2.1) + 0.4 * wave(5.3)) * amount,
        dy: (MOTION.swayY * (wave(7.7, 0.7) - 0.8 * breath) + MOTION.nod * energy) * amount,
        breath: 1 + MOTION.breathDepth * breath * amount,
      },
    };
  }

  private gap(): number {
    return BLINK.minGap + (BLINK.maxGap - BLINK.minGap) * this.random();
  }
}
