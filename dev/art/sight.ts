import {
  Box3,
  Quaternion,
  Ray,
  Raycaster,
  Vector3,
  type Object3D,
  type PerspectiveCamera,
} from 'three';
import { VEHICLE_PRESETS } from '../../src/shared/presets';
import type { VehicleSnapshot, Vec3 } from '../../src/shared/types';
import type { TrackPosition } from '../../src/shared/circuit/track';
import type { CitySimulation } from '../../src/core/city-simulation';

export type Target = Vec3 & { name: string };
export function streetTargets(city: CitySimulation) {
  const { position: p } = city.getVehicleSnapshot();
  const goals: Target[] = [];
  const stop = city.getCurbZoneVisual();
  if (stop.active && Math.hypot(stop.x - p.x, stop.z - p.z) < 65)
    goals.push({ name: 'stop', x: stop.x, y: 0.055, z: stop.z });
  for (const m of city.navigation.getGuidePoints()) {
    const d = Math.hypot(m.x - p.x, m.z - p.z);
    if (d > 7 && d < 50)
      goals.push({ name: m.brakingHint ? 'brake' : 'route', x: m.x, y: 0.055, z: m.z });
  }
  return goals;
}
export function trackTargets(loc: TrackPosition) {
  const goals: Target[] = [];
  const { points } = loc.track;
  const cell = loc.index - (loc.index % 2);
  for (let j = 4; j <= 36; j += 2) {
    const p = points[(cell + j) % points.length]!;
    goals.push({ name: 'line-' + p.s, x: p.x, y: p.y + 0.05, z: p.z });
  }
  return goals;
}

// 5 by 3 samples on a metre-wide patch. Measure chassis occlusion separately
// from contrast: the latter needs the actual pixels and both graphics backends.
export function visibility(
  camera: PerspectiveCamera,
  v: Pick<VehicleSnapshot, 'presetId' | 'position' | 'rotation' | 'tick' | 'speedKmh'>,
  goals: Target[],
  meshes?: Object3D[],
) {
  const p = VEHICLE_PRESETS[v.presetId];
  const box = new Box3(
    new Vector3(-p.halfWidthM, -p.halfHeightM, -p.halfLengthM),
    new Vector3(p.halfWidthM, p.halfHeightM, p.halfLengthM),
  );
  const inverse = new Quaternion().copy(v.rotation).invert();
  const eye = camera.position.clone().sub(v.position).applyQuaternion(inverse);
  camera.updateMatrixWorld();
  const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const ahead = new Vector3(right.z, 0, -right.x);
  const ray = meshes ? new Raycaster() : undefined;
  return {
    tick: v.tick,
    fov: camera.fov,
    eye: camera.position.toArray(),
    speed: v.speedKmh,
    targets: goals.map((g) => {
      const center = new Vector3().copy(g);
      let covered = 0,
        outside = 0,
        blocked = 0,
        offscreen = 0;
      for (let i = -2; i <= 2; i++)
        for (let j = -1; j <= 1; j++) {
          const point = center
            .clone()
            .addScaledVector(right, i * 0.25)
            .addScaledVector(ahead, j * 0.2);
          const ndc = point.clone().project(camera);
          const bit = 1 << ((i + 2) * 3 + j + 1);
          if (Math.max(Math.abs(ndc.x), Math.abs(ndc.y), Math.abs(ndc.z)) > 1) {
            outside++;
            offscreen |= bit;
            continue;
          }
          if (ray && meshes) {
            const direction = point.clone().sub(camera.position);
            ray.far = direction.length();
            ray.set(camera.position, direction.normalize());
            if (ray.intersectObjects(meshes, false).length) blocked |= bit;
          }
          const dir = point.sub(v.position).applyQuaternion(inverse).sub(eye);
          const hit = new Ray(eye, dir.clone().normalize()).intersectBox(box, new Vector3());
          if (hit && hit.distanceTo(eye) < dir.length()) covered++;
        }
      const distance = center.distanceTo(v.position);
      const ndc = center.project(camera);
      return {
        name: g.name,
        distance,
        covered,
        outside,
        ...(meshes ? { blocked, offscreen } : {}),
        x: (1 + ndc.x) * 640,
        y: (1 - ndc.y) * 360,
      };
    }),
  };
}
