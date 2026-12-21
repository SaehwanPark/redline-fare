import { clamp, lerp, smoothstep } from '../shared/math';
import { SURFACES } from '../shared/surfaces';
import { driveLoadBlend } from '../shared/tire-feedback';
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
  // Equal torque can overwhelm just one driven tire. On corner entry
  // blend back to the axle budget so the inside tire can't cut all power.
  const straight = driveLoadBlend(speed) * (1 - smoothstep(0.05, 0.5, Math.abs(steer)));
  const bumps = SURFACES[vehicle.dominantSurface].bumpAmplitudeM;
  // Apply headroom before clamping so a taller gear can use the full pedal.
  const fraction = 0.9 - 0.03 * smoothstep(0.002, 0.022, bumps);
  const limit = Math.min(1, vehicle.wheelThrottleLimit * fraction);
  const budget = lerp(vehicle.tractionThrottle, limit, straight);
  const target = Math.max(0.1, budget * (1 - 0.22 * turning));
  const rate = previous < 0.3 ? 0.015 : 0.02;
  const delta = target - previous;
  // Filter the suspension ripple without delaying a change of surface or gear.
  const ripple = smoothstep(0.003, 0.012, bumps);
  const filter = 0.18 - 0.14 * ripple * (1 - smoothstep(0.08, 0.24, Math.abs(delta)));
  // On a rough straight lift faster than we feed torque back in.
  const response = lerp(filter, delta < 0 ? 0.42 : 0.09, straight * ripple);
  return Math.abs(delta) < 0.001 ? target : previous + clamp(delta * response, -0.04, rate);
}
