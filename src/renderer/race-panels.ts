import * as THREE from 'three';
import { MeshBatch, type Point } from './mesh-batch';

export function panels() {
  return {
    paint: new MeshBatch(),
    trim: new MeshBatch(),
    glass: new MeshBatch(),
    brakes: new MeshBatch(),
    heads: new MeshBatch(),
    hazards: new MeshBatch(),
    reverse: new MeshBatch(),
  };
}
export type Body = ReturnType<typeof panels>;
export function strut(
  batch: MeshBatch,
  color: number,
  a: Point,
  b: Point,
  width: number,
  depth: number,
) {
  if (a[0] !== b[0]) {
    const dir = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const part = new THREE.BoxGeometry(width, dir.length(), depth);
    part.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()),
    );
    batch.add(part.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), color);
    return;
  }
  const angle = Math.atan2(b[2] - a[2], b[1] - a[1]);
  batch.add(
    new THREE.BoxGeometry(width, Math.hypot(b[1] - a[1], b[2] - a[2]), depth)
      .rotateX(angle)
      .translate(a[0], (a[1] + b[1]) / 2, (a[2] + b[2]) / 2),
    color,
  );
}

// Rounded longitudinal sections defined by z, half width, lower and upper y.
// Shared vertices smooth light across the canopy but keep its base separate.
export function loft(
  batch: MeshBatch,
  tint: number,
  sections: readonly (readonly [number, number, number, number])[],
  round = 0.72,
) {
  const profile = new THREE.CatmullRomCurve3(
    sections.map(([z, w, lo]) => new THREE.Vector3(z, w, lo)),
  );
  const top = new THREE.CatmullRomCurve3(
    sections.map(([z, w, , hi]) => new THREE.Vector3(z, w, hi)),
  );
  const steps = (sections.length - 1) * 6,
    sides = 48;
  const points: number[] = [],
    indices: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const { x: z, y: w, z: low } = profile.getPoint(i / steps);
    const high = top.getPoint(i / steps).z;
    for (let j = 0; j < sides; j++) {
      const angle = (j * 2 * Math.PI) / sides;
      const shape = (n: number) => Math.sign(n) * Math.abs(n) ** round;
      points.push(
        w * shape(Math.cos(angle)),
        (high + low + (high - low) * shape(Math.sin(angle))) / 2,
        z,
      );
      if (i === 0) continue;
      const a = (i - 1) * sides + j,
        b = (i - 1) * sides + ((j + 1) % sides);
      indices.push(a, b, b + sides, a, b + sides, a + sides);
    }
  }
  for (let j = 1; j < sides - 1; j++) {
    const last = steps * sides;
    indices.push(0, j + 1, j, last, last + j, last + j + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  batch.add(geo, tint);
}

export function aerofoil(w: number, pivot: Point, chord: number) {
  const panel = new MeshBatch();
  panel.box(0x222933, [2 * w, 0.032, chord], [0, 0, 0], 0.014);
  panel.box(0xd1ea63, [2 * w, 0.014, 0.017], [0, 0.013, chord / 2 - 0.007]);
  return { panel, pivot };
}
