import type { NpcProxyTransform } from './phase2-types';
import type { VehiclePreset } from './presets';

// A center-distance test can arm a collider while bumpers still overlap.
// Project both rectangles onto both cars' axes, including oblique crossings.
export function overlapsNpc(
  x: number,
  z: number,
  yawRad: number,
  car: Readonly<Pick<VehiclePreset, 'halfLengthM' | 'halfWidthM'>>,
  n: Readonly<Pick<NpcProxyTransform, 'x' | 'z' | 'yawRad' | 'halfLengthM' | 'halfWidthM'>>,
  gap: number,
): boolean {
  const dx = n.x - x;
  const dz = n.z - z;
  const c = Math.cos(yawRad);
  const s = Math.sin(yawRad);
  const nc = Math.cos(n.yawRad);
  const ns = Math.sin(n.yawRad);
  const cos = Math.abs(c * nc + s * ns);
  const sin = Math.abs(c * ns - s * nc);
  return (
    Math.abs(dx * c - dz * s) < car.halfWidthM + n.halfWidthM * cos + n.halfLengthM * sin + gap &&
    Math.abs(dx * s + dz * c) < car.halfLengthM + n.halfLengthM * cos + n.halfWidthM * sin + gap &&
    Math.abs(dx * nc - dz * ns) <
      n.halfWidthM + car.halfWidthM * cos + car.halfLengthM * sin + gap &&
    Math.abs(dx * ns + dz * nc) < n.halfLengthM + car.halfLengthM * cos + car.halfWidthM * sin + gap
  );
}
