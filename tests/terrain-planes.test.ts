import * as THREE from 'three';
import { expect, it } from 'vitest';
import { roadPlanes, terrainPlanes } from '../src/renderer/circuit-planes';

function ridge() {
  const mesh = new THREE.BufferGeometry();
  const pos = new THREE.Float32BufferAttribute([1, 3, 1, 5, 3, 1, 1, 4, 4, 2, 1, -3, 0, 3, 2], 3);
  mesh.setAttribute('position', pos);
  mesh.setAttribute('color', pos.clone());
  mesh.setIndex([0, 2, 1, 0, 1, 3, 4, 2, 1]);
  mesh.computeVertexNormals();
  return mesh;
}

for (const corner of [0, 2] as const) {
  it('keeps a shared ridge in place with flat data from corner ' + corner, () => {
    const source = ridge(),
      body = terrainPlanes(source, corner);
    const index = body.index!;
    const plane = body.getAttribute('groundPlane');
    const ids = new Set<number>();
    for (let f = 0; f < 3; f++) {
      const id = index.getX(f * 3 + corner);
      ids.add(id);
      const n = new THREE.Vector3().fromBufferAttribute(plane, id);
      expect(n.length()).toBeCloseTo(1, 6);
      for (let j = 0; j < 3; j++) {
        const k = f * 3 + j,
          mapped = index.getX(k);
        for (const key of ['position', 'normal', 'color']) {
          const before = new THREE.Vector3().fromBufferAttribute(
            source.getAttribute(key),
            source.index!.getX(k),
          );
          const after = new THREE.Vector3().fromBufferAttribute(body.getAttribute(key), mapped);
          expect(after).toEqual(before);
          if (key === 'position') expect(n.dot(after)).toBeCloseTo(plane.getW(id), 5);
        }
      }
    }
    expect(ids.size).toBe(3);
    expect(plane.count).toBeLessThan(index.count);
  });
}
it('widens the index when many triangles share one corner', () => {
  const source = ridge();
  const indices = new Uint16Array(65535 * 3);
  for (let i = 0; i < indices.length; i += 3) indices.set([0, 2, 1], i);
  source.setIndex(new THREE.BufferAttribute(indices, 1));
  const mesh = terrainPlanes(source, 0);
  expect(mesh.index!.array).toBeInstanceOf(Uint32Array);
  expect(mesh.index!.getX(1)).toBeGreaterThan(65535);
  expect(mesh.getAttribute('position').getY(mesh.index!.getX(1))).toBe(4);
});

for (const corner of [0, 2] as const) {
  it(
    'preserves the two face orientations and reconstructs a banked seam from corner ' + corner,
    () => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          [10, 3, 4, 11, 4, 6, 13, 2, 4, 14, 2, 6, 15, 2, 4, 16, 2, 6],
          3,
        ),
      );
      geo.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute(
          [-3, 4291, -3, 4295, 0, 4291, 0, 4295, 2, 4291, 2, 4295],
          2,
        ),
      );
      geo.setIndex([0, 2, 3, 0, 3, 1, 2, 4, 5, 2, 5, 3]);
      const partition = roadPlanes(geo, corner);
      const index = geo.index!;
      const slope = geo.getAttribute('roadSlope');
      expect(Array.from(partition.array)).toEqual([0, 2, 3, 0, 3, 1, 2, 4, 5, 2, 5, 3]);
      expect(Array.from(index.array)).toEqual(
        corner === 0 ? [0, 2, 3, 1, 0, 3, 2, 4, 5, 3, 2, 5] : [2, 3, 0, 0, 3, 1, 4, 5, 2, 2, 5, 3],
      );
      for (let i = 0; i < 4; i++) {
        const id = index.getX(3 * i + corner);
        expect([slope.getX(id), slope.getY(id), slope.getZ(id), slope.getW(id)]).toEqual([
          1, -0.5, 0, 2,
        ]);
      }
    },
  );
}
it('keeps collapsed faces finite', () => {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(8), 2));
  geo.setIndex([0, 2, 3, 0, 3, 1]);
  roadPlanes(geo, 0);
  expect(Array.from(geo.getAttribute('roadSlope').array).every(Number.isFinite)).toBe(true);
});
