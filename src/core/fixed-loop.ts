import { FIXED_DT } from '../shared/types';

/**
 * Pure 120Hz fixed-timestep accumulator.
 * Clamps frame deltas to prevent spiral-of-death stalls after tab switches.
 */
export class FixedTimestepLoop {
  readonly stepSec: number;
  private readonly maxFrameDtSec: number;
  private readonly maxStepsPerFrame: number;
  private accumulatorSec = 0;

  constructor(stepSec = FIXED_DT, maxFrameDtSec = 0.05, maxStepsPerFrame = 8) {
    this.stepSec = stepSec;
    this.maxFrameDtSec = maxFrameDtSec;
    this.maxStepsPerFrame = maxStepsPerFrame;
  }

  reset(): void {
    this.accumulatorSec = 0;
  }

  /**
   * Advances accumulator by frameDtSec and invokes onStep for each fixed tick.
   * Returns interpolation alpha in [0, 1) for smooth rendering between ticks.
   */
  advance(frameDtSec: number, onStep: (dt: number) => void): number {
    const safeDt = frameDtSec > 0 && Number.isFinite(frameDtSec) ? frameDtSec : 0;
    const clampedDt = safeDt > this.maxFrameDtSec ? this.maxFrameDtSec : safeDt;
    this.accumulatorSec += clampedDt;

    let steps = 0;
    while (this.accumulatorSec >= this.stepSec && steps < this.maxStepsPerFrame) {
      onStep(this.stepSec);
      this.accumulatorSec -= this.stepSec;
      steps += 1;
    }

    if (steps === this.maxStepsPerFrame && this.accumulatorSec >= this.stepSec) {
      // Drop excess backlog to keep controls responsive after extreme stalls
      this.accumulatorSec = this.accumulatorSec % this.stepSec;
    }

    return this.accumulatorSec / this.stepSec;
  }

  getAlpha(): number {
    return this.accumulatorSec / this.stepSec;
  }
}
