import type { VehicleSnapshot } from './types';
export type TireCue = 'quiet' | 'scrub' | 'spin' | 'slide' | 'lock';
export function isSkidding(cue: TireCue) {
  return cue === 'spin' || cue === 'slide' || cue === 'lock';
}
// Hysteresis operates on physics ticks. Passenger scoring still reads raw forces.
export function tireCue(v: Readonly<VehicleSnapshot>, frontSplit: number): TireCue {
  const prev = v.tireCue;
  if (!v.groundedWheels || v.autoStopActive || v.speedMs < (isSkidding(prev) ? 1 : 1.5))
    return 'quiet';
  let spin = 0,
    lock = 0,
    side = 0;
  for (let i = 0; i < 4; i++) {
    const w = v.wheels[i]!;
    if (!w.grounded) continue;
    if (i < 2 ? frontSplit > 0 : frontSplit < 1) spin = Math.max(spin, w.slipRatio);
    lock = Math.max(lock, -w.slipRatio);
    side = Math.max(side, Math.abs(w.slipAngleRad));
  }
  if (v.brakingLightsOn && lock >= (prev === 'lock' ? 0.13 : 0.19)) return 'lock';
  if (
    side >= (prev === 'slide' ? 0.085 : 0.12) ||
    Math.abs(v.slipAngleDeg) > (prev === 'slide' ? 5 : 8)
  )
    return 'slide';
  if (v.engineLoad > 0 && spin >= (prev === 'spin' ? 0.155 : 0.205)) return 'spin';
  return v.maxGripUtilization >= (prev === 'scrub' ? 0.69 : 0.75) ? 'scrub' : 'quiet';
}
