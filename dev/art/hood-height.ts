import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  Euler,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Raycaster,
  Vector2,
} from 'three';
import { buildCoachwork } from '../../src/renderer/vehicle-coachwork';
import { VEHICLE_PRESET_ORDER, VEHICLE_PRESETS } from '../../src/shared/presets';
import type { VehicleSnapshot } from '../../src/shared/types';

const [before, after] = process.argv.slice(2);
assert(before && after);
const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const rows = [];
for (const car of VEHICLE_PRESET_ORDER) {
  // Use the same chassis pose and visual pitch/roll as the renderer.
  const parts = buildCoachwork(VEHICLE_PRESETS[car]);
  const material = new MeshBasicMaterial();
  const vehicle = new Group(),
    body = new Group();
  vehicle.add(body);
  const meshes = Object.values(parts).map((batch) => new Mesh(batch.build(), material));
  body.add(...meshes);
  const camera = new PerspectiveCamera(55, 16 / 9, 0.2, 960),
    ray = new Raycaster();
  const ndc = new Vector2();
  const samples = [-0.4, 0, 0.4];
  function height(v: VehicleSnapshot, m: number[]) {
    assert.equal(m.length, 17);
    vehicle.position.copy(v.position);
    vehicle.quaternion.copy(v.rotation);
    const wt = v.weightTransfer;
    body.rotation.copy(new Euler(wt.visualPitchRad, 0, wt.visualRollRad, 'YXZ'));
    vehicle.updateMatrixWorld(true);
    camera.fov = m[0]!;
    camera.matrix.fromArray(m, 1);
    camera.matrix.decompose(camera.position, camera.quaternion, camera.scale);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    return samples.map((x) => {
      // Highest intervening body pixel down this column, in CSS pixels.
      for (let y = 360; y < 720; y++) {
        ray.setFromCamera(ndc.set(x, 1 - (2 * (y + 0.5)) / 720), camera);
        if (ray.intersectObjects(meshes, false).length) return 720 - y;
      }
      return 0;
    });
  }
  for (const time of ['midday', 'late_night']) {
    for (const backend of ['webgpu', 'webgl2']) {
      const key = [car, time, 'hood', backend].join('-');
      const read = (dir: string) => {
        const path = join(dir, key);
        const data = JSON.parse(readFileSync(path + '.json', 'utf8'));
        assert.equal(hash(readFileSync(path + '.png')), data.sha256);
        assert(data.result.calls <= 100 && data.result.scale === 1 && data.state.hood);
        assert.equal(data.state.vehicle.presetId, car);
        const { camera, ...state } = data.state;
        return {
          revision: data.revision,
          cameraRevision: data.cameraRevision,
          sha: data.sha256,
          camera,
          state,
          heights: height(state.vehicle, camera),
        };
      };
      const a = read(before),
        b = read(after);
      assert.deepEqual(a.state, b.state);
      assert(
        b.heights.every((h, i) => h > 24 && h < a.heights[i]! && h < 160),
        key + ' ' + b.heights,
      );
      console.log(key, a.heights.join('/'), b.heights.join('/'));
      rows.push({ key, a, b });
    }
  }
  for (const mesh of meshes) mesh.geometry.dispose();
  material.dispose();
}
writeFileSync(join(after, 'hood.json'), JSON.stringify(rows));
