import * as THREE from 'three';
import { expect, it } from 'vitest';
import { NearbyInstances, type Placement } from '../src/renderer/nearby-instances';

it('keeps the densest square intact when crossing cell boundaries in either direction', () => {
  const items: Placement[] = [];
  for (let z = -3; z <= 3; z++)
    for (let x = -3; x <= 3; x++) {
      const n = Math.max(Math.abs(x), Math.abs(z)) <= 1 ? 4 : 1;
      for (let j = 0; j < n; j++)
        items.push({ center: [80 * x, j, 80 * z], size: [1, 1, 1], yaw: 0, color: 0x805020 });
    }
  const field = new NearbyInstances(
    items,
    new THREE.BoxGeometry(),
    new THREE.MeshBasicMaterial(),
    1,
  );
  try {
    const { mesh } = field;
    expect(mesh.instanceMatrix.count).toBe(36);
    expect(mesh.instanceColor?.count).toBe(36);
    const matrix = new THREE.Matrix4();
    for (const x of [-240, -40.01, -40, 0, 39.99, 40, 210, 40, 0, -100, -300]) {
      field.update(x, 0);
      const visible = items.filter(
        ({ center: p }) => Math.abs(p[0] / 80 - Math.round(x / 80)) <= 1 && Math.abs(p[2]) <= 80,
      );
      expect(mesh.count).toBe(visible.length);
      visible.forEach((item, i) => {
        mesh.getMatrixAt(i, matrix);
        expect(matrix.elements.slice(12, 15)).toEqual(item.center);
      });
    }
  } finally {
    field.dispose();
  }
});

it('keeps only the local peak when dense groves are far apart', () => {
  const entries: Placement[] = [];
  for (const x of [-800, 0, 800])
    for (let i = 0; i < 5; i++)
      entries.push({ center: [x, i, 0], size: [1, 1, 1], yaw: 0, color: 0xffffff });
  const group = new NearbyInstances(
    entries,
    new THREE.BoxGeometry(),
    new THREE.MeshBasicMaterial(),
    2,
  );
  try {
    expect(group.mesh.instanceMatrix.count).toBe(5);
    const { mesh } = group;
    mesh.computeBoundingSphere();
    mesh.frustumCulled = true;
    const bounds = mesh.boundingSphere!;
    for (const x of [80, 400, 800, 400, -800, 0]) {
      group.update(x, 0);
      const empty = x === 400;
      expect(mesh.count).toBe(empty ? 0 : 5);
      expect(mesh.boundingSphere).toBe(bounds);
      expect(bounds.isEmpty()).toBe(empty);
      if (!empty) {
        const center = x === 80 ? 0 : x;
        expect(bounds.center.x).toBe(center);
        for (const y of [-0.5, 4.5])
          expect(bounds.containsPoint(new THREE.Vector3(center, y, 0))).toBe(true);
      }
    }
  } finally {
    group.dispose();
  }
});
