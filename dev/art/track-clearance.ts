import * as THREE from 'three';
import { circuitTiles } from '../../src/shared/circuit/ribbon';
import type { Track } from '../../src/shared/circuit/track';
import { CircuitBatches } from '../../src/renderer/circuit-batches';
import { trackSide } from '../../src/renderer/circuit-pits';
import type { Disposable } from '../../src/renderer/mesh-batch';

// Keep the original indices so every triangle is audited, even when distant.
class AllCells extends CircuitBatches {
  override add() {}
}
type Face = { id: number; box: THREE.Box3; points: THREE.Vector3[]; rim: THREE.Vector3[] };
function overlap(face: Face, triangle: THREE.Vector3[]) {
  let polygon = triangle;
  function trim(distance: (v: THREE.Vector3) => number) {
    if (!polygon.length) return;
    const clipped: THREE.Vector3[] = [];
    let a = polygon.at(-1)!,
      da = distance(a);
    for (const b of polygon) {
      const db = distance(b);
      if (da < 0 !== db < 0) clipped.push(a.clone().lerp(b, da / (da - db)));
      if (db >= 0) clipped.push(b);
      a = b;
      da = db;
    }
    polygon = clipped;
  }
  const v = face.points;
  if (face.rim.length) {
    const [p, q] = face.rim as [THREE.Vector3, THREE.Vector3];
    const x = q.x - p.x,
      z = q.z - p.z;
    const slack = Math.hypot(x, z) * 0.002;
    trim((r) => z * (r.x - p.x) - x * (r.z - p.z) - slack);
    if (!polygon.length) return null;
  }
  for (let i = 0; i < 3; i++) {
    const p = v[i]!,
      q = v[(i + 1) % 3]!;
    const x = q.x - p.x,
      z = q.z - p.z;
    // The outside edge shares its Float32 endpoints with the physical rail.
    // Leave 2 mm on that edge only; keep interior diagonals fully covered.
    trim((r) => z * (r.x - p.x) - x * (r.z - p.z));
    if (!polygon.length) return null;
  }
  const plane = new THREE.Plane().setFromCoplanarPoints(v[0]!, v[1]!, v[2]!);
  const height = (p: THREE.Vector3) => plane.distanceToPoint(p) / plane.normal.y;
  // Thin grid paint is intentionally on the road. The roof and the
  // suspension's vertical excursion fit below 2.3 metres.
  trim((p) => height(p) - 0.07);
  trim((p) => 2.3 - height(p));
  return polygon[0] ?? null;
}
const cell = (x: number) => Math.floor(x / 12);
export function roadVolume(track: Track) {
  const grid = new Map<number, Face[]>();
  for (const { floor } of circuitTiles(track)) {
    const positions = new Float32Array(floor.xyz);
    for (const [k, index] of floor.segments.entries()) {
      for (let j = 0; j < 16; j++) {
        const points = [0, 1, 2].map((l) =>
          new THREE.Vector3().fromArray(positions, 3 * floor.indices[k * 48 + j * 3 + l]!),
        );
        const box = new THREE.Box3().setFromPoints(points);
        box.min.y += 0.07;
        box.max.y += 2.3;
        const rim = (j < 2 ? [1, 0] : j >= 14 ? [16, 17] : []).map((l) =>
          new THREE.Vector3().fromArray(positions, 3 * (k * 18 + l)),
        );
        const face = { id: index * 16 + j, box, points, rim };
        for (let x = cell(box.min.x); x <= cell(box.max.x); x++)
          for (let z = cell(box.min.z); z <= cell(box.max.z); z++) {
            const key = x * 65536 + z;
            const list = grid.get(key);
            if (list) list.push(face);
            else grid.set(key, [face]);
          }
      }
    }
  }
  const bounds = new THREE.Box3();
  return (triangle: THREE.Vector3[]) => {
    bounds.setFromPoints(triangle);
    for (let x = cell(bounds.min.x); x <= cell(bounds.max.x); x++)
      for (let z = cell(bounds.min.z); z <= cell(bounds.max.z); z++) {
        const faces = grid.get(x * 65536 + z);
        if (!faces) continue;
        for (const face of faces) {
          if (!bounds.intersectsBox(face.box)) continue;
          const hit = overlap(face, triangle);
          if (hit) return { station: Math.floor(face.id / 16), point: hit.toArray() };
        }
      }
    return null;
  };
}

export function fixtureStudy(track: Track) {
  const probe = roadVolume(track);
  const p = track.points[0]!;
  const sample = [
    new THREE.Vector3(p.x, p.y - 1, p.z),
    new THREE.Vector3(p.x, p.y + 4, p.z),
    new THREE.Vector3(p.x + 0.1, p.y + 4, p.z + 0.1),
  ];
  if (!probe(sample) || probe(sample.map((v) => v.clone().addScalar(12000))))
    throw Error('Broken road volume test');
  const scene = new THREE.Scene(),
    resources: Disposable[] = [];
  let triangles = 0,
    count = 0;
  const examples = new Map<number, object>();
  try {
    trackSide(track, scene, resources, new AllCells());
    for (const [layer, mesh] of scene.children.entries()) {
      if (!(mesh instanceof THREE.Mesh)) throw Error('Unknown furniture geometry');
      const geo = mesh.geometry as THREE.BufferGeometry;
      const pos = geo.getAttribute('position'),
        idx = geo.getIndex();
      const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      for (let i = 0; i < (idx?.count ?? pos.count); i += 3) {
        triangles++;
        for (let j = 0; j < 3; j++) v[j]!.fromBufferAttribute(pos, idx ? idx.getX(i + j) : i + j);
        const hit = probe(v);
        if (hit) {
          count++;
          const n = Math.floor(hit.station / 50);
          if (!examples.has(n))
            examples.set(n, {
              layer,
              triangle: i / 3,
              vertices: v.map((p) => p.toArray()),
              ...hit,
            });
        }
      }
    }
    return { triangles, count, spots: examples.size, examples: [...examples.values()].slice(0, 5) };
  } finally {
    for (const item of resources) item.dispose();
  }
}
