import { clamp, smoothstep } from '../shared/math';
import { FIXED_DT } from '../shared/types';

export const MOUSE_STEP = 0.0024;

// Relative horizontal motion is immediate. Integrate the return on the same
// clock as the pedal, including when a render frame contains several ticks.
export class MouseSteering {
  position = 0;
  private idle = 0;
  private unwinding = false;

  reset(): void {
    this.position = 0;
    this.idle = 0;
    this.unwinding = false;
  }

  move(dx: number, response: number): void {
    if (!dx) return;
    this.position = clamp(this.position + dx * MOUSE_STEP * response, -1, 1);
    // A deliberate crossing of centre becomes a new turn.
    this.unwinding = this.position * dx < 0;
    this.idle = 0;
  }

  advance(): void {
    if (!this.position) return;
    this.idle += FIXED_DT;
    // Bridge small gaps between mouse events, then ease into the return.
    const rate = this.unwinding ? 1.9 : smoothstep(0.1, 0.2, this.idle);
    const step = (0.85 + 2.8 * Math.abs(this.position)) * rate * FIXED_DT;
    this.position -= clamp(this.position, -step, step);
  }
}
