import { clamp, smoothstep } from '../shared/math';
import { SURFACES } from '../shared/surfaces';
import type { VehicleSnapshot } from '../shared/types';

// One 120 Hz pedal stroke. Follow the available driven axle load, anticipate
// steering, then feed power back in as lateral acceleration subsides. The
// recorder receives the resulting continuous pedal, just like a pad trigger.
export function keyThrottle(
  previous: number,
  vehicle: Readonly<VehicleSnapshot>,
  steer: number,
): number {
  if (!previous) return 0.16; // A tap also releases the curb-stop wait.
  const speed = vehicle.forwardSpeedMs;
  const turning =
    smoothstep(3, 11, speed) *
    Math.max(Math.abs(steer) * 0.6, smoothstep(0.12, 0.92, Math.abs(vehicle.weightTransfer.latG)));
  const target = Math.max(0.1, vehicle.tractionThrottle * (1 - 0.22 * turning));
  const rate = previous < 0.3 ? 0.015 : 0.02;
  const delta = target - previous;
  // Filter the suspension ripple without delaying a change of surface or gear.
  const ripple = smoothstep(0.003, 0.012, SURFACES[vehicle.dominantSurface].bumpAmplitudeM);
  const response = 0.18 - 0.14 * ripple * (1 - smoothstep(0.08, 0.24, Math.abs(delta)));
  return Math.abs(delta) < 0.001 ? target : previous + clamp(delta * response, -0.04, rate);
}
