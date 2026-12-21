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
  const speed = vehicle.forwardSpeedMs;
  const rolling = smoothstep(5, 13, speed);
  // A tap releases a curb stop. On the move, take up drive gently after a lift.
  if (!previous) return vehicle.autoStopActive ? 0.16 : 0.16 - 0.06 * rolling;
  const turning =
    smoothstep(3, 11, speed) *
    Math.max(Math.abs(steer) * 0.6, smoothstep(0.12, 0.92, Math.abs(vehicle.weightTransfer.latG)));
  // As rolling protection fades, keep following the lightest driven tire
  // through the turn and the transfer of weight on exit.
  const wheelLoad = driveLoadBlend(speed);
  const straight = wheelLoad * (1 - smoothstep(0.05, 0.5, Math.abs(steer)));
  const surface = SURFACES[vehicle.dominantSurface];
  const bumps = surface.bumpAmplitudeM;
  // Apply headroom before clamping so a taller gear can use the full pedal.
  // Repeated bumps at high speed can unload the driven axle faster than
  // the pedal can lift. Reserve a little more travel as the bump rate rises.
  const bumpRate = bumps * surface.bumpSpatialFreq * speed;
  const fraction =
    0.9 - 0.03 * smoothstep(0.002, 0.022, bumps) - 0.045 * smoothstep(1.8, 2.4, bumpRate);
  const limit = Math.min(1, vehicle.wheelThrottleLimit * fraction);
  const budget = lerp(vehicle.tractionThrottle, limit, wheelLoad);
  const target = Math.max(0.1, budget * (1 - 0.22 * turning));
  // Ease off the initial ramp as the pedal passes 30% travel.
  const rate = lerp(0.015 - 0.003 * rolling, 0.02, smoothstep(0.2, 0.4, previous));
  const delta = target - previous;
  // Filter the suspension ripple without delaying a change of surface or gear.
  const ripple = smoothstep(0.003, 0.012, bumps);
  const filter = 0.18 - 0.14 * ripple * (1 - smoothstep(0.08, 0.24, Math.abs(delta)));
  // On a rough straight lift faster than we feed torque back in.
  const response = lerp(filter, delta < 0 ? 0.42 : 0.09, straight * ripple);
  return Math.abs(delta) < 0.001 ? target : previous + clamp(delta * response, -0.04, rate);
}
