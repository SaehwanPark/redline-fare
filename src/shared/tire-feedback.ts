import type { VehicleSnapshot } from './types';
import { smoothstep } from './math';

// Includes the fastest exercise in the skills test. Allow for speedometer rounding
// and one physics step of acceleration/deceleration at the transition.
export const ROLLING_LIMIT_KMH = 65;
export function isRollingSpeed(speedMs: number): boolean {
  return speedMs * 3.6 < ROLLING_LIMIT_KMH + 0.5;
}

export function rollingGrip(speedMs: number): number {
  return 1 - smoothstep(ROLLING_LIMIT_KMH + 1, 85, speedMs * 3.6);
}
// Start allowing for the lightest powered tire before rolling assistance fades.
export function driveLoadBlend(forwardSpeedMs: number): number {
  return smoothstep(ROLLING_LIMIT_KMH - 3, ROLLING_LIMIT_KMH + 1, forwardSpeedMs * 3.6);
}

export type TireCue = 'quiet' | 'scrub' | 'spin' | 'slide' | 'lock';
export function isSkidding(cue: TireCue) {
  return cue === 'spin' || cue === 'slide' || cue === 'lock';
}
// Hysteresis operates on physics ticks. Passenger scoring still reads raw forces.
export function tireCue(
  v: Readonly<VehicleSnapshot>,
  frontSplit: number,
  elasticLimit: number,
): TireCue {
  const prev = v.tireCue;
  if (!v.groundedWheels || v.autoStopActive || isRollingSpeed(v.speedMs)) return 'quiet';
  let spin = 0,
    lock = 0,
    side = 0,
    scrub = false;
  const holding = prev === 'scrub';
  for (let i = 0; i < 4; i++) {
    const w = v.wheels[i]!;
    if (!w.grounded) continue;
    if (i < 2 ? frontSplit > 0 : frontSplit < 1) spin = Math.max(spin, w.slipRatio);
    lock = Math.max(lock, -w.slipRatio);
    const angle = Math.abs(w.slipAngleRad);
    side = Math.max(side, angle);
    // High longitudinal utilization inside the tire's elastic range is
    // useful traction. Require lateral scrub or braking on the same wheel.
    if (
      w.gripUtilization >= (holding ? 0.69 : 0.75) &&
      (angle >= (holding ? 0.03 : 0.04) || -w.slipRatio > 0.5 * elasticLimit)
    )
      scrub = true;
  }
  if (v.brakingLightsOn && lock >= (prev === 'lock' ? 0.13 : 0.19)) return 'lock';
  if (
    side >= (prev === 'slide' ? 0.085 : 0.12) ||
    Math.abs(v.slipAngleDeg) > (prev === 'slide' ? 5 : 8)
  )
    return 'slide';
  if (v.engineLoad > 0 && spin >= (prev === 'spin' ? 0.155 : 0.205)) return 'spin';
  if (v.engineLoad > 0 && spin > elasticLimit + (holding ? 0 : 0.015)) return 'scrub';
  return scrub ? 'scrub' : 'quiet';
}
