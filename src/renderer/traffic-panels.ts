import * as THREE from 'three';
import type { MeshBatch } from './mesh-batch';

// Coordinates in collider fractions. Use the exact outer width, length
// and lamp mounts of each traffic class. Bend the windscreen and the
// shoulder in plan, then share normals around the quarter-circle returns.
type Section = readonly [y: number, halfWidth: number, nose: number, tail: number, radius: number];

function ring(vertices: number[], [y, w, a, b, r]: Section) {
  const bow = Math.min(0.019, (b - a - 2 * r) * 0.25);
  for (const end of [-1, 1]) {
    const z = end < 0 ? a : b;
    for (let j = 0; j <= 6; j++) {
      const x = j / 3 - 1;
      vertices.push(-end * (w - r) * x, y, z - end * bow * x * x);
    }
    for (let k = 1; k <= 3; k++) {
      const angle = (k * Math.PI) / 6;
      vertices.push(
        -end * (w - r + r * Math.sin(angle)),
        y,
        z - end * (bow + r * (1 - Math.cos(angle))),
      );
    }
    for (let k = 3; k >= 1; k--) {
      const angle = (k * Math.PI) / 6;
      vertices.push(
        -end * (w - r + r * Math.sin(angle)),
        y,
        (end < 0 ? b : a) + end * (bow + r * (1 - Math.cos(angle))),
      );
    }
  }
}

export function loft(batch: MeshBatch, tint: number, ...sections: Section[]) {
  const vertices: number[] = [],
    indices: number[] = [];
  for (const s of sections) ring(vertices, s);
  const stride = vertices.length / (3 * sections.length);
  for (let row = 1; row < sections.length; row++) {
    for (let k = 0; k < stride; k++) {
      const a = (row - 1) * stride + k,
        b = (row - 1) * stride + ((k + 1) % stride);
      indices.push(a, a + stride, b + stride, a, b + stride, b);
    }
  }
  // Keep a hard edge at the lid and an uninterrupted soft curve around
  // the side. The top cap has a separate ring of vertex normals.
  const lid = vertices.length / 3;
  vertices.push(...vertices.slice(-stride * 3));
  const [height, , front, rear] = sections.at(-1)!;
  vertices.push(0, height, (front + rear) * 0.5);
  for (let k = 0; k < stride; k++) indices.push(lid + stride, lid + ((k + 1) % stride), lid + k);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  batch.add(geo, tint);
}
