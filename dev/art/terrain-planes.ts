import * as THREE from 'three';
import assert from 'node:assert/strict';
import { roadPlanes, terrainPlanes } from '../../src/renderer/circuit-planes';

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

// Check the rendered mesh itself, including the duplicated finish-line seam.
// Reconstruct both UV components along both edges from the face gradients.
export function checkRibbon(original: THREE.BufferGeometry, corner: 0 | 2) {
  const geo = original.clone();
  const src = roadPlanes(geo, corner);
  const idx = geo.index!;
  const p = geo.getAttribute('position'),
    uv = geo.getAttribute('uv');
  const plane = geo.getAttribute('groundPlane'),
    slope = geo.getAttribute('roadSlope');
  const seen = new Uint8Array(p.count);
  assert.equal(src.count, idx.count);
  assert.equal(idx.count, original.index!.count);
  assert.equal(p.count, original.getAttribute('position').count);
  let gap = 0,
    drift = 0,
    area = Infinity;
  for (let i = 0; i < idx.count; i += 3) {
    const id = idx.getX(i + corner);
    assert.equal(seen[id], 0);
    seen[id] = 1;
    const a = idx.getX(i),
      b = idx.getX(i + 1),
      c = idx.getX(i + 2);
    const j0 = src.getX(i) === a ? 0 : src.getX(i + 1) === a ? 1 : 2;
    const nx = plane.getX(id),
      ny = plane.getY(id),
      nz = plane.getZ(id);
    assert(Math.abs(nx * nx + ny * ny + nz * nz - 1) < 1e-6);
    const det =
      (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a)) -
      (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a));
    area = Math.min(area, Math.abs(det) * 0.5);
    for (let j = 0; j < 3; j++) {
      const q = idx.getX(i + j);
      assert.equal(src.getX(i + j), original.index!.getX(i + j));
      assert.equal(q, src.getX(i + ((j + j0) % 3)));
      gap = Math.max(
        gap,
        Math.abs(p.getX(q) * nx + p.getY(q) * ny + p.getZ(q) * nz - plane.getW(id)),
      );
      const x = p.getX(q) - p.getX(a),
        z = p.getZ(q) - p.getZ(a);
      drift = Math.max(
        drift,
        Math.abs(uv.getX(a) + x * slope.getX(id) + z * slope.getY(id) - uv.getX(q)),
        Math.abs(uv.getY(a) + x * slope.getZ(id) + z * slope.getW(id) - uv.getY(q)),
      );
    }
  }
  assert(area > 1e-8 && gap < 0.002 && drift < 0.0001, JSON.stringify({ area, gap, drift }));
  geo.dispose();
  return { corner, triangles: idx.count / 3, vertices: p.count, area, gap, drift };
}
