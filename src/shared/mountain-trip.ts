import { FIXED_DT } from './types';

type Stage = 'down' | 'braking' | 'turn' | 'up' | 'complete' | 'closed';

// Crossing times are interpolated between physics ticks. Sum them before rounding
// to the nearest display millisecond, independently of the pause and stop clocks.
export class MountainTrip {
  stage: Stage = 'down';
  down = 0;
  up = 0;
  invalid = false;

  get total() {
    return this.down + this.up;
  }

  finish(uphill: boolean, seconds: number, valid: boolean) {
    if (this.stage !== (uphill ? 'up' : 'down') || !Number.isFinite(seconds) || seconds <= 0)
      return false;
    this.invalid ||= !valid;
    if (uphill) {
      this.up = seconds / FIXED_DT;
      this.stage = 'complete';
    } else {
      this.down = seconds / FIXED_DT;
      this.stage = 'braking';
    }
    return true;
  }

  stop(speedMs: number, grounded: number) {
    if (this.stage === 'braking' && grounded === 4 && Math.abs(speedMs) < 0.13) this.stage = 'turn';
  }

  confirm(paused: boolean) {
    if (this.stage !== 'turn' || paused) return false;
    this.stage = 'up';
    return true;
  }

  close() {
    this.stage = 'closed';
  }
}
