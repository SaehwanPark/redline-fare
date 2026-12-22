import * as THREE from 'three';
import assert from 'node:assert/strict';
import { terrainPlanes } from '../../src/renderer/circuit-planes';

// Exercise both provoking-vertex conventions against the original indexed
// triangles. Reordering otherwise identical faces could also move a cell.
export function checkPlanes(source: THREE.BufferGeometry, corner: 0 | 2) {
  const mesh = terrainPlanes(source, corner);
  const src = source.index!,
    idx = mesh.index!;
  assert.equal(idx.count, src.count);
  const frames = mesh.getAttribute('groundPlane');
  const pairs = ['position', 'color', 'normal'].map(
    (key) => [source.getAttribute(key), mesh.getAttribute(key)] as const,
  );
  const pos = mesh.getAttribute('position');
  const eq = new THREE.Vector3(),
    a = new THREE.Vector3(),
    u = new THREE.Vector3(),
    v = new THREE.Vector3();
  let gap = 0,
    empty = 0;
  for (let k = 0; k < idx.count; k += 3) {
    const id = idx.getX(k + corner);
    assert.equal(id, k / 3);
    eq.fromBufferAttribute(frames, id);
    const w = frames.getW(id);
    for (let j = 0; j < 3; j++) {
      const p = src.getX(k + j),
        q = idx.getX(k + j);
      for (const [s, t] of pairs) {
        if (s.getX(p) !== t.getX(q) || s.getY(p) !== t.getY(q) || s.getZ(p) !== t.getZ(q))
          throw Error('Vertex mismatch at ' + (k + j));
      }
      gap = Math.max(gap, Math.abs(eq.dot(a.fromBufferAttribute(pos, q)) - w));
    }
    u.fromBufferAttribute(pos, idx.getX(k)).sub(a);
    v.fromBufferAttribute(pos, idx.getX(k + 1)).sub(a);
    u.cross(v).normalize();
    if (!u.lengthSq()) empty++;
    assert(u.distanceTo(eq) < 1e-6);
  }
  assert(gap < 0.002);
  const attributes = Object.values(mesh.attributes).reduce((sum, a) => sum + a.array.byteLength, 0);
  const expanded = idx.count * 52;
  assert(attributes < expanded);
  mesh.dispose();
  return {
    corner,
    triangles: idx.count / 3,
    empty,
    gap,
    vertices: pos.count,
    attributes,
    expanded,
  };
}
