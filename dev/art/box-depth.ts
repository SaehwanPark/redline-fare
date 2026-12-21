import type { VehicleSnapshot } from '../../src/shared/types';
import type { WallDef } from '../../src/shared/world-layout';
import type { VehiclePreset } from '../../src/shared/presets';

type Axis = readonly [number, number, number];
const dot = (a: Axis, b: Axis) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function cross(a: Axis, b: Axis): Axis {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

// Independent box intersection from the published pose. Test the face
// normals and the nine edge-pair axes, including pitch and roll.
export function boxDepth(
  v: Pick<VehicleSnapshot, 'position' | 'rotation'>,
  p: Readonly<VehiclePreset>,
  w: WallDef,
) {
  const { x, y, z, w: q } = v.rotation;
  const c = Math.cos(w.yawRad),
    s = Math.sin(w.yawRad);
  const a: Axis[] = [
    [1 - 2 * (y * y + z * z), 2 * (x * y + z * q), 2 * (x * z - y * q)],
    [2 * (x * y - z * q), 1 - 2 * (x * x + z * z), 2 * (y * z + x * q)],
    [2 * (x * z + y * q), 2 * (y * z - x * q), 1 - 2 * (x * x + y * y)],
  ];
  const b: Axis[] = [
    [c, 0, -s],
    [0, 1, 0],
    [s, 0, c],
  ];
  const offset: Axis = [
    v.position.x - w.centerX,
    v.position.y - w.heightM * 0.5,
    v.position.z - w.centerZ,
  ];
  let best = Infinity;
  function test(n: Axis) {
    const len2 = dot(n, n);
    if (len2 < 1e-12) return;
    const r =
      Math.abs(dot(n, a[0]!)) * p.halfWidthM +
      Math.abs(dot(n, a[1]!)) * p.halfHeightM +
      Math.abs(dot(n, a[2]!)) * p.halfLengthM +
      Math.abs(dot(n, b[0]!)) * w.halfWidthX +
      Math.abs(n[1]) * w.heightM * 0.5 +
      Math.abs(dot(n, b[2]!)) * w.halfLengthZ;
    best = Math.min(best, (r - Math.abs(dot(n, offset))) / Math.sqrt(len2));
  }
  for (const i of a) test(i);
  for (const j of b) test(j);
  for (const i of a) for (const j of b) test(cross(i, j));
  return best;
}
