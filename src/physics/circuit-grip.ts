import { lerp, smoothstep } from '../shared/math';
import type { DrivingModeParams } from '../shared/presets';

// Feed forward the load of *this* wheel. Global ABS and drivetrain feedback
// still see actual slip on the next tick. This layer never adds wheel torque.
export class CircuitGrip {
  private brakeSeconds = 0;
  private braking = 0;
  private accelerating = 0;
  private brakeRatio = 1;
  private driveRatio = 1;

  reset() {
    this.brakeSeconds = this.braking = this.accelerating = 0;
  }

  update(
    mode: DrivingModeParams,
    brake: number,
    handbrake: number,
    forward: number,
    yawRate: number,
    slip: number,
    dt: number,
  ) {
    if (forward <= 0 || handbrake > 0) {
      this.reset();
      return;
    }
    // A short tap must not move the brake point in a sequence of turns.
    // Phase in per-wheel modulation during sustained, hard service braking.
    this.brakeSeconds = brake > 0.65 ? Math.min(0.14, this.brakeSeconds + dt) : 0;
    this.braking = smoothstep(0.065, 0.14, this.brakeSeconds);
    this.brakeRatio = 0.95 + 0.06 * (1 - mode.absStrength);

    // Reserve a little more grip as lateral acceleration builds. Fade out
    // while sliding so a driver can still rotate the car under power.
    const turn = smoothstep(1.5, 4, Math.abs(yawRate) * forward);
    const freedom = 1 - mode.tcsStrength;
    this.driveRatio = lerp(0.99 + 0.02 * freedom, 0.95 + 0.05 * freedom, turn);
    this.accelerating = 1 - smoothstep(0.06, 0.14, Math.abs(slip));
  }

  limit(request: number, peak: number, serviceBrake: number, drive: number) {
    if (request < 0 && serviceBrake > 0)
      return lerp(request, Math.max(request, -peak * this.brakeRatio), this.braking);
    if (request > 0 && drive > 0)
      return lerp(request, Math.min(request, peak * this.driveRatio), this.accelerating);
    return request;
  }
}
