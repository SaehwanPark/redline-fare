import type { CurbKinematicCommand } from '../dispatch';
import type { NpcProxyTransform } from '../shared/phase2-types';
import type { VehiclePreset } from '../shared/presets';

// Kinematic bodies cannot push each other apart. Check the next pose on
// both cars' axes, allowing a little room for motion between physics ticks.
export function curbPoseOccupied(
  pose: Readonly<CurbKinematicCommand>,
  car: Readonly<VehiclePreset>,
  nearby: readonly NpcProxyTransform[],
): boolean {
  const c = Math.cos(pose.yawRad);
  const s = Math.sin(pose.yawRad);
  const gap = 0.2;
  for (let i = 0; i < nearby.length; i++) {
    const n = nearby[i]!;
    if (!n.active) continue;
    const dx = n.x - pose.x;
    const dz = n.z - pose.z;
    const nc = Math.cos(n.yawRad);
    const ns = Math.sin(n.yawRad);
    const cos = Math.abs(c * nc + s * ns);
    const sin = Math.abs(c * ns - s * nc);
    if (
      Math.abs(dx * c - dz * s) < car.halfWidthM + n.halfWidthM * cos + n.halfLengthM * sin + gap &&
      Math.abs(dx * s + dz * c) <
        car.halfLengthM + n.halfLengthM * cos + n.halfWidthM * sin + gap &&
      Math.abs(dx * nc - dz * ns) <
        n.halfWidthM + car.halfWidthM * cos + car.halfLengthM * sin + gap &&
      Math.abs(dx * ns + dz * nc) <
        n.halfLengthM + car.halfLengthM * cos + car.halfWidthM * sin + gap
    )
      return true;
  }
  return false;
}
