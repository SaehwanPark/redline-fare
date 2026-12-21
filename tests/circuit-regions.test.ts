import * as THREE from 'three';
import { expect, it } from 'vitest';
import { CircuitRegions } from '../src/renderer/circuit-regions';
import { forestRegions, forestRadius } from '../src/renderer/circuit-landscape';
import { instanceCellSize, type Placement } from '../src/renderer/nearby-instances';
import type { Disposable } from '../src/renderer/mesh-batch';

it('preserves every triangle and its sampling order through the whole visible approach', () => {
  const groups = new CircuitRegions(160, 6, 7);
  const scene = new THREE.Scene();
  const positions = [],
    indices = [];
  for (let x = -4160; x <= 4160; x += 160) {
    const i = positions.length / 3;
    positions.push(x, 1, 0, x + 8, 1, 32, x - 8, 1, 32);
    indices.push(i, i + 2, i + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial();
  const resources: Disposable[] = [geo, mat];
  groups.surface(scene, geo, mat, resources);
  const meshes = scene.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh);
  const all = meshes.map((o) => Array.from(o.geometry.index!.array));
  expect(all.flat()).toEqual(indices);
  for (const x of [-828, -160.001, -160, -0.001, 0, 159.99, 160, 2800, 16]) {
    groups.update(x, 0);
    const active = meshes.filter((m) => m.visible);
    expect(active.length).toBeLessThanOrEqual(3);
    const ids = new Set(active.flatMap((o) => Array.from(o.geometry.index!.array)));
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++)
      if (Math.abs(pos.getX(i) - x) < 860) expect(ids.has(i)).toBe(true);
    expect(meshes.map((o) => Array.from(o.geometry.index!.array))).toEqual(all);
  }
  for (const r of resources) r.dispose();
});

it('retains all trees in range while hiding distant regions on both sides of zero', () => {
  const scene = new THREE.Scene();
  const entries: Placement[] = [];
  const range = instanceCellSize * forestRadius;
  for (let x = -4200; x < 4200; x += 83)
    for (let z = -4200; z < 4200; z += 107)
      entries.push({ center: [x, 0, z], yaw: 0, color: 0x375428, size: [1, 1, 1] });
  const groups = forestRegions();
  const resources: Disposable[] = [];
  groups.plants(
    scene,
    'fir',
    entries,
    new THREE.PlaneGeometry(),
    new THREE.MeshBasicMaterial(),
    resources,
  );
  const m = new THREE.Matrix4();
  for (const p of [-2700, -760, -40.001, -40, 0, 39.999, 40, 1320, 3010, 380, -552]) {
    groups.update(p, -p);
    const active = scene.children.filter(
      (o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh && o.visible,
    );
    expect(active.length).toBeLessThanOrEqual(4);
    const live = new Set<number>();
    for (const part of active)
      for (let i = 0; i < part.count; i++) {
        part.getMatrixAt(i, m);
        live.add(m.elements[12] * 65536 + m.elements[14]);
      }
    expect(live.size).toBeLessThan(entries.length);
    const visible = entries.filter(
      ({ center: [x, , z] }) => Math.abs(x - p) <= range && Math.abs(z + p) <= range,
    );
    expect(visible.every(({ center: [x, , z] }) => live.has(x * 65536 + z))).toBe(true);
  }
  for (const r of resources) r.dispose();
});
