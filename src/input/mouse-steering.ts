import { clamp, smoothstep } from '../shared/math';
import { applyMouseSteerCurve } from '../shared/mouse-curve';
import { VEHICLE_PRESETS, type AssistConfig } from '../shared/presets';
import { FIXED_DT } from '../shared/types';

export const MOUSE_STEP = 0.0024;

// Relative horizontal motion is immediate. Integrate the return on the same
// clock as the pedal, including when a render frame contains several ticks.
export class MouseSteering {
  position = 0;
  private idle = 0;
  private unwinding = false;

  constructor(public assist: Readonly<AssistConfig> = VEHICLE_PRESETS.ff_compact.assist) {}

  get steer(): number {
    return applyMouseSteerCurve(
      -this.position,
      this.assist.mouseSteerSensitivity,
      this.assist.mouseSteerExponent,
    );
  }

  reset(): void {
    this.position = 0;
    this.idle = 0;
    this.unwinding = false;
  }

  move(dx: number, response: number): void {
    if (!dx) return;
    this.position = clamp(this.position + dx * MOUSE_STEP * response, -1, 1);
    // Repeated small reports in the return direction are one continuous
    // gesture. Start a fresh turn only once we cross centre or steer away.
    const back = this.position * dx < 0;
    if (!back || !this.unwinding) this.idle = 0;
    this.unwinding = back;
  }

  advance(): void {
    if (!this.position) return;
    this.idle += FIXED_DT;
    // Bridge gaps between mouse reports. The axis uses the key return speed;
    // the nonlinear curve and analog wheel damping ease it into neutral.
    const ramp = this.unwinding
      ? 2.5 * smoothstep(1 / 60, 1 / 30, this.idle)
      : smoothstep(0.05, 0.075, this.idle);
    const step = this.assist.steerReturnRate * ramp * FIXED_DT;
    this.position -= clamp(this.position, -step, step);
  }
}
