import * as THREE from 'three';
import { fitsFence } from './circuit-barrier';
import { edge } from '../shared/circuit/ribbon';
import type { Track } from '../shared/circuit/track';
import type { relief } from './circuit-relief';

// A small drainage shelf, eroded slope and return skirt continue below
// the rails. Drop the inside of tight corners more steeply to keep clear
// of the opposite track. The last strip is buried inside the valley mesh.
export function cuttings(track: Track, field: ReturnType<typeof relief>) {
  const vertices: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const c = new THREE.Color();
  const { points } = track;
  for (const side of [-1, 1]) {
    for (let i = 0; i <= points.length; i++) {
      const p = points[i % points.length]!;
      const r = edge(p, 4 * side),
        x = p.x + p.rx * r,
        z = p.z + p.rz * r,
        y = p.y + p.bank * r;
      const room = field.closest(x + p.rx * side * 5.6, z + p.rz * side * 5.6).d;
      const extent = 0.14 + Math.min(5.46, Math.max(0, room - 0.7) * 1.34);
      const base = vertices.length / 3;
      for (const k of [0, 1, 2, 3]) {
        const shift = k === 0 ? 0 : k === 1 ? extent * 0.29 : extent;
        const xx = x + shift * p.rx * side,
          zz = z + shift * p.rz * side;
        const v =
          k === 0
            ? y - 0.002
            : k === 1
              ? y - 0.14
              : k === 2
                ? Math.min(y - 0.4, field.ground(xx, zz) - 0.2)
                : y - 10;
        vertices.push(xx, v, zz);
        c.setHex(k < 2 ? 0x8a864d : k === 2 ? 0x5b6439 : 0x303721).multiplyScalar(
          0.9 + 0.15 * Math.sin(p.s * 0.29),
        );
        colors.push(c.r, c.g, c.b);
        uv.push((i === points.length ? track.length : p.s) / 15, (shift + y - v) / 15);
        // At the Arena the two wall faces already meet. There is no
        // visible earth between the back of one and the other approach.
        if (!i || !k || !fitsFence(track, i - 1, side)) continue;
        const a = base + k - 5;
        if (side === 1) indices.push(a, a + 1, a + 5, a, a + 5, a + 4);
        else indices.push(a, a + 5, a + 1, a, a + 4, a + 5);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
