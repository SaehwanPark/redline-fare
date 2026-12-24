import type { ProcessedInputFrame } from '../shared/types';

const ramp = 60;

// All durations are simulation ticks. The two clocks run concurrently.
export class DrivingPenalty {
  constructor(private readonly mode: 'city' | 'circuit' = 'circuit') {}
  private get target() {
    return this.mode === 'city' ? 25 / 3.6 : 10;
  }
  private outside = 0;
  private recovery = 0;
  private wall = 0;
  private gap = 0;
  private riding = 0;
  private charged = false;
  private impact = 0;

  reset() {
    this.outside = this.recovery = this.wall = this.gap = this.riding = this.impact = 0;
    this.charged = false;
  }

  get slowing() {
    return this.outside >= 120;
  }
  get wallLimited() {
    return this.wall > 0 && this.wall >= this.recovery;
  }
  get remaining() {
    return Math.max(this.wall, this.recovery);
  }

  // Keep the largest normal impulse per unit mass across adjacent rail tiles.
  contact(deltaSpeed: number) {
    this.impact = Math.max(this.impact, deltaSpeed);
  }

  advance(inside: number, speed: number, pushing = true) {
    if (this.wall) this.wall--;
    if (this.recovery) this.recovery--;
    if (this.slowing) {
      if (inside >= 3 && speed <= this.target + 0.5) {
        const delay = this.mode === 'city' ? 120 : 180 + Math.min(240, this.outside - 120);
        this.outside = 0;
        this.recovery = Math.max(this.recovery, delay + ramp);
      } else this.outside++;
    } else if (!inside) {
      if (this.recovery) {
        this.outside = 120;
      } else this.outside++;
    } else this.outside = 0;

    const hit = this.impact;
    this.impact = 0;
    if (!hit) {
      if (++this.gap >= 8) {
        this.charged = false;
        this.riding = 0;
      }
      return 1;
    }
    this.gap = 0;
    this.riding = speed > 4 && (pushing || this.riding >= 36) ? this.riding + 1 : 0;
    if (this.riding >= 36) this.wall = Math.max(this.wall, 120 + ramp);
    if (this.charged || hit < 2) return 1;
    this.charged = true;
    const tier = hit >= 10 ? 3 : hit >= 5 ? 2 : 1;
    const duration = this.mode === 'city' ? tier * 60 : tier === 3 ? 300 : tier * 90;
    this.wall = Math.max(this.wall, duration + ramp);
    return 1 - tier * 0.15;
  }

  apply(input: ProcessedInputFrame, speed: number, forward: number) {
    if (!this.slowing && !this.remaining) return;
    // In reverse the accelerator is the service brake.
    if (forward < -0.8) {
      if (forward < -4) input.brake = 0;
      return;
    }
    input.throttle *= Math.max(0, 1 - this.remaining / ramp);
    const excess = this.riding >= 36 ? speed - 4 : this.slowing ? speed - this.target : 0;
    if (this.slowing) input.throttle = Math.min(input.throttle, Math.max(0, -excess));
    if (excess > 0 && forward > 1)
      input.brake = Math.max(input.brake, Math.min(0.85, excess * 0.25));
  }
}
