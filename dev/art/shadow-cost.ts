// Reconstruct the contact shadow from the archived pose, independently
// of renderer.info. Any additional face outside the decal still fails.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CircuitShadow } from '../../src/renderer/circuit-shadow';
import { parseTrack, TrackPosition, type Track } from '../../src/shared/circuit/track';
import { VEHICLE_PRESETS, type VehicleId } from '../../src/shared/presets';
import type { VehicleSnapshot } from '../../src/shared/types';

const cache = new Map<string, Track>();

export function shadowFaces(
  id: string,
  car: VehicleId,
  pose: Pick<VehicleSnapshot, 'position' | 'rotation'>,
) {
  let road = cache.get(id);
  if (!road) {
    if (!['gp', 'north', 'south'].includes(id)) throw Error('Unexpected circuit');
    road = parseTrack(JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')), id);
    cache.set(id, road);
  }
  const root = new THREE.Object3D();
  root.position.copy(pose.position);
  root.quaternion.copy(pose.rotation);
  let distance = Infinity;
  let nearest = 0;
  for (const [i, point] of road.points.entries()) {
    const d = root.position.distanceToSquared(point);
    if (d < distance) {
      nearest = i;
      distance = d;
    }
  }
  const loc = new TrackPosition(road, nearest).update(root.position);
  const patch = new CircuitShadow();
  const mesh = new THREE.Mesh(patch.geometry, new THREE.MeshBasicMaterial());
  const preset = VEHICLE_PRESETS[car];
  mesh.scale.set(preset.halfWidthM * 2.8, 1, preset.halfLengthM * 2.48);
  patch.update(mesh, root, loc);
  const faces = patch.geometry.drawRange.count / 3;
  mesh.material.dispose();
  patch.geometry.dispose();
  return faces;
}
