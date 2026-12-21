import { clamp, degToRad, lerp, smoothstep } from '../shared/math';
import type { TireConfig, VehiclePreset } from '../shared/presets';

// Build cornering force earlier in the elastic range. Keep the original
// tire response at parking speed, for handbrake turns and at racing speeds.
export function cornerSupport(
  forward: number,
  steer: number,
  handbrake: number,
  slip: number,
): number {
  const speed = forward * 3.6;
  const lock = smoothstep(0.35, 1, Math.abs(steer));
  return (
    smoothstep(36 + 13 * lock, 58 + 7 * lock, speed) *
    smoothstep(0.4, 1.6, forward * Math.max(Math.abs(steer), Math.abs(slip) * 4)) *
    (1 - smoothstep(90 - 18 * lock, 112 - 20 * lock, speed)) *
    (1 - smoothstep(0, 0.25, handbrake)) *
    (1 - smoothstep(0.08, 0.14, Math.abs(slip)))
  );
}

// Aim each front tire along its own path through the turn. At parking speeds
// allow full lock while the lateral speed is too small to build tire force.
export function rollingSteer(
  requested: number,
  forward: number,
  lateral: number,
  tire: Readonly<TireConfig>,
  grip: number,
  stiffness: number,
): number {
  const speed = Math.hypot(forward, lateral);
  const maxSlip = Math.min(0.11, tire.slipAnglePlateauStartRad / tire.lateralStiffness) / stiffness;
  if (speed <= 1.35 * maxSlip) return requested;
  const angle = -Math.atan2(forward < 0 ? -lateral : lateral, Math.abs(forward));
  const limit = speed < 1.35 ? Math.asin((1.35 * maxSlip) / speed) : maxSlip;
  const rolling = clamp(requested, angle - limit, angle + limit);
  return lerp(requested, clamp(rolling, -degToRad(40), degToRad(40)), grip);
}

// In the tire model the elastic range ends at 95% demand. Limit the *net*
// force, including reverse drive and braking, before deriving slip or forces.
export function rollingDemand(request: number, peak: number, grip: number): number {
  const available = peak * 0.95;
  return lerp(request, clamp(request, -available, available), grip);
}

export function reverseSteer(angle: number, speed: number, wheelbase: number, mu: number) {
  const lock = Math.atan(wheelbase * Math.min(0.6 / speed, (3.2 * mu) / (speed * speed)));
  return clamp(angle, -lock, lock);
}

// At full lock the inside wheel still has to follow the arc. As the car
// stops, remove residual rotation and lateral velocity at the rear axle.
// Solve in contact space so body roll and pitch don't masquerade as drift.
export function constrainRollingAxle(
  preset: Readonly<VehiclePreset>,
  forward: number,
  lateral: number,
  yawRate: number,
  grip: number,
  dt: number,
  out: { yaw: number; side: number },
): void {
  const wheelbase = preset.frontAxleZM + preset.rearAxleZM;
  const speed = Math.abs(forward);
  const maxYaw = (0.8 * speed) / (wheelbase + 0.8 * preset.halfTrackM);
  out.yaw = clamp((clamp(yawRate, -maxYaw, maxYaw) - yawRate) * grip, -dt * 12, dt * 12);
  const inside = speed - Math.abs(yawRate + out.yaw) * preset.halfTrackM;
  const limit = Math.max(1.35, inside) * 0.09;
  const rear = lateral + (preset.rearAxleZM - preset.comOffsetZM) * out.yaw;
  // When the car is broadside, an extra lateral impulse would scrub off
  // speed before the wheels can align with travel. Let yaw recover first
  // during the transition. Keep full damping once in the low-speed band.
  const alignment =
    grip === 1 ? 1 : lerp(1, smoothstep(0.9, 1, grip), smoothstep(2, 8, Math.abs(rear)));
  out.side = alignment * clamp((clamp(rear, -limit, limit) - rear) * grip, -dt * 10, dt * 10);
}

// Damp real rear slip, keeping the normal side velocity of the nose on a
// tight arc. In reverse, track the yaw of a rolling bicycle model.
export function rollingYawAcceleration(
  forward: number,
  lateral: number,
  steer: number,
  wheelbase: number,
  yawRate: number,
  rearSlip: number,
  grip: number,
  support: number,
): number {
  const edge = forward < 0 ? 0.045 : lerp(0.07, 0.026, support);
  const excess = rearSlip - clamp(rearSlip, -edge, edge);
  // Recover a slide already underway as the car slows into the protected
  // band. Pick the closer direction of travel after 125 ms of existing yaw
  // so a backwards slide does not cause a sudden 180-degree turn.
  if (
    (Math.abs(rearSlip) > 0.1 && Math.hypot(forward, lateral) > 12) ||
    (forward < -12 && Math.abs(lateral) > -forward * Math.tan(0.06))
  ) {
    let angle = Math.atan2(lateral, forward);
    const predicted = angle + yawRate * 0.125;
    angle -= Math.round(predicted / Math.PI) * Math.PI;
    const desired = -clamp(angle * 8, -4.5, 4.5);
    return clamp((desired - yawRate) * 30, -32, 32) * Math.min(1, grip * 48);
  }
  if (forward < 0) {
    const target = (forward * Math.tan(steer)) / wheelbase;
    if (forward < -6) return ((target - yawRate) * 18 - excess * 55) * grip;
    return ((target - yawRate) * 13 - excess * Math.max(1.35, -forward) * 18) * grip;
  }
  return -excess * Math.max(1.35, forward) * 18 * Math.max(grip, support);
}
