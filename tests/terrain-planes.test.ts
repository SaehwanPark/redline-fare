import * as THREE from 'three';
import { expect, it } from 'vitest';
import { terrainPlanes } from '../src/renderer/circuit-planes';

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
