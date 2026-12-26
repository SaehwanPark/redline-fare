import * as T from 'three';
import type { Track } from '../../../src/shared/circuit/track';
import { circuitTiles } from '../../../src/shared/circuit/ribbon';
import type { BuiltVehicleMeshes } from '../../../src/renderer/vehicle-rig';
import { wheelRadius, type VehiclePreset } from '../../../src/shared/presets';

// Raster mesh vertices, with the exact index order of the physical road.
// Unlike the suspension ray this uses the closest point on each finite face.
export function clearance(track: Track, at: number, car: BuiltVehicleMeshes, p: VehiclePreset) {
  const faces: T.Triangle[] = [];
  for (const { floor } of circuitTiles(track)) {
    const xyz = new Float32Array(floor.xyz);
    for (const [j, i] of floor.segments.entries()) {
      if (Math.abs(i - at) > 3) continue;
      const v = (n: number) => new T.Vector3().fromArray(xyz, 3 * floor.indices[n]!);
      for (let n = j * 48; n < (j + 1) * 48; n += 3)
        faces.push(new T.Triangle(v(n), v(n + 1), v(n + 2)));
    }
  }
  const hit = new T.Vector3();
  return car.wheelPivots.map(
    ({ position }, i) =>
      Math.min(...faces.map((f) => f.closestPointToPoint(position, hit).distanceTo(position))) -
      wheelRadius(p, i),
  );
}
