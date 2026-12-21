import * as THREE from 'three';
import type { VehicleId } from '../shared/presets';
import { MeshBatch, type Point } from './mesh-batch';
import { rims } from './circuit-coachwork';

export const tyreRadius = 0.317;
const steel = 0xc7d4dd;
const dark = 0x151923;

// A surface of revolution around the axle. Share the edge normals around
// the circumference but keep the machined faces distinct from each bevel.
function ring(
  batch: MeshBatch,
  x0: number,
  r0: number,
  x1: number,
  r1: number,
  tint: number,
  n = 32,
) {
  const xyz: number[] = [],
    normals: number[] = [],
    indices: number[] = [];
  const dx = x1 - x0,
    dr = r1 - r0,
    norm = Math.hypot(dx, dr);
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n,
      c = Math.cos(a),
      s = Math.sin(a);
    xyz.push(x0, r0 * c, r0 * s, x1, r1 * c, r1 * s);
    for (let j = 0; j < 2; j++) normals.push(-dr / norm, (dx * c) / norm, (dx * s) / norm);
    const start = i * 2,
      end = ((i + 1) % n) * 2;
    if (r0 > 0) indices.push(start, end, start + 1);
    if (r1 > 0) indices.push(start + 1, end, end + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  batch.add(geo, tint);
}

export function buildWheel(id: VehicleId = 'ff_compact') {
  const b = new MeshBatch();
  const [spokes, width, tint] = rims[id];
  const rubber = 0x1c2028;
  // Closed inward face and tread. A narrow raised rub strip frames the rim.
  ring(b, -0.099, 0, -0.099, 0.291, dark, 24);
  ring(b, -0.099, 0.291, -0.081, tyreRadius, rubber);
  ring(b, -0.081, tyreRadius, 0.079, tyreRadius, 0x161920);
  ring(b, 0.079, tyreRadius, 0.101, 0.301, 0x222630);
  ring(b, 0.101, 0.301, 0.111, 0.281, 0x191d26);
  ring(b, 0.111, 0.281, 0.103, 0.236, rubber);
  ring(b, 0.103, 0.236, 0.109, 0.227, 0x636b79);
  ring(b, 0.109, 0.227, 0.109, 0.213, steel);
  ring(b, 0.109, 0.213, 0.06, 0.198, 0x222b39);
  ring(b, 0.06, 0.198, 0.06, 0.17, 0x0d121a);
  ring(b, 0.06, 0.17, 0.06, 0, 0x525968);
  const turn = id.startsWith('fr_') ? 0.029 : id === 'rr_classic' ? -0.02 : 0.01;
  const spoke = (angle: number, x: number, r: number, z: number): Point => {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    return [x, r * c - z * s, r * s + z * c];
  };
  for (let i = 0; i < spokes; i++) {
    const angle = (Math.PI * 2 * i) / spokes;
    const root = (t: number, x: number) => spoke(angle, x, 0.036, t * width * 0.28);
    const edge = (t: number, x: number) => spoke(angle, x, 0.222, turn + t * width * 0.55);
    for (const side of [-1, 1]) {
      const a = side < 0 ? side : 0,
        c = side < 0 ? 0 : side;
      const far = (i: number) => edge(i, i ? 0.095 : 0.108);
      const near = (i: number) => root(i, i ? 0.087 : 0.101);
      b.quad(side < 0 ? tint : steel, near(a), far(a), far(c), near(c));
      if (side > 0) b.quad(0x313a47, near(side), far(side), edge(side, 0.066), root(side, 0.067));
      else b.quad(0x313a47, root(side, 0.067), edge(side, 0.066), far(side), near(side));
    }
  }
  ring(b, 0.074, 0.057, 0.103, 0.052, 0x67727d, 16);
  ring(b, 0.103, 0.052, 0.106, 0.025, tint, 16);
  ring(b, 0.106, 0.025, 0.106, 0, 0x172432, 16);
  for (let i = 0; i < 5; i++) {
    const a = (2 * Math.PI * i) / 5;
    b.add(
      new THREE.CircleGeometry(0.007, 6)
        .rotateY(Math.PI / 2)
        .translate(...spoke(a, 0.1125, 0.038, 0)),
      0x87919c,
    );
    b.add(
      new THREE.CylinderGeometry(0.007, 0.007, 0.009, 6, 1, true)
        .rotateZ(Math.PI / 2)
        .translate(...spoke(a, 0.108, 0.038, 0)),
      steel,
    );
  }
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    b.quad(
      0x1c242c,
      spoke(a, 0.061, 0.128, -0.013),
      spoke(a, 0.061, 0.16, 0.011),
      spoke(a, 0.061, 0.16, 0.017),
      spoke(a, 0.061, 0.128, -0.007),
    );
  }
  return b.build();
}
