import * as THREE from 'three';
import type { Section } from '../shared/circuit/practice';
import type { Track } from '../shared/circuit/track';
import { MeshBatch, type Point } from './mesh-batch';
import { offset } from './circuit-landscape';

// Place the stripe on the timing plane, even when the gate falls between two
// samples. The flags sit behind the barrier and don't change the collision mesh.
export function practiceGates(track: Track, section: Section, scene: THREE.Scene) {
  const batch = new MeshBatch();
  const navy = 0x0b1a29,
    ivory = 0xfff8ee;
  function mark(at: number, finish: boolean) {
    const { points, length } = track;
    let index = points.length - 1;
    while (index > 0 && points[index]!.s > at) index--;
    const a = points[index]!,
      b = points[(index + 1) % points.length]!;
    const f = (at - a.s) / ((b.s || length) - a.s);
    const mix = (x: number, y: number) => x + (y - x) * f;
    function pos(r: number, y: number, z = 0): Point {
      const x = offset(a, r, y, z),
        w = offset(b, r, y, z);
      return [mix(x[0], w[0]), mix(x[1], w[1]), mix(x[2], w[2])];
    }
    const left = mix(a.left, b.left),
      right = mix(a.right, b.right);
    const accent = finish ? 0xffca30 : 0x44f4d6;
    const count = Math.round((left + right) / 0.37);
    if (at > 0.9 && at < length - 0.9) {
      const wide = (left + right) / count;
      for (let n = 0; n < count; n++) {
        const x = n * wide - left;
        for (let j = -1; j < 1; j++) {
          const z = j * 0.36;
          batch.quad(
            finish && (j + n) % 2 ? navy : accent,
            pos(x, 0.046, z),
            pos(x + wide, 0.046, z),
            pos(x + wide, 0.046, z + 0.36),
            pos(x, 0.046, z + 0.36),
          );
        }
      }
    }
    for (const side of [-1, 1]) {
      const r = side * ((side < 0 ? left : right) + mix(a.runoff, b.runoff) + 0.27);
      const flag = (x: number, y: number) => pos(r + side * x, y);
      const band = (tint: number, x: number, y: number, w: number, h: number) =>
        batch.quad(tint, flag(x, y), flag(x + w, y), flag(x + w, y + h), flag(x, y + h));
      band(navy, 0, -0.4, 0.095, 5.9);
      band(accent, 0.095, 1.3, 1.1, 0.65);
      for (let j = 0; j < 6; j++) {
        const y = 1.95 + j * 0.51;
        const tint = finish ? (j % 2 ? ivory : navy) : j % 2 ? navy : accent;
        if (finish) {
          band(tint, 0.095, y, 0.55, 0.51);
          band(tint === navy ? ivory : navy, 0.645, y, 0.55, 0.51);
        } else {
          for (const k of [0, 1]) {
            const x = 0.095 + k * 0.55,
              y0 = y + (k ? 0.24 : 0),
              y1 = y + (k ? 0 : 0.24);
            batch.quad(
              tint,
              flag(x, y0),
              flag(x + 0.55, y1),
              flag(x + 0.55, y1 + 0.51),
              flag(x, y0 + 0.51),
            );
          }
        }
      }
      band(accent, 0.095, finish ? 5.01 : 5.25, 1.1, 0.36);
    }
  }
  mark(section.from, false);
  mark(section.to, true);
  const geo = batch.build();
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);
  return {
    dispose() {
      scene.remove(mesh);
      geo.dispose();
      mat.dispose();
    },
  };
}
