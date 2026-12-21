import { signage } from './circuit-signs';
import { catchFence } from './circuit-fence';
import type { CircuitBatches } from './circuit-batches';
import * as THREE from 'three';
import type { Track, Station } from '../shared/circuit/track';
import { MeshBatch, type Disposable } from './mesh-batch';
import { historicPaddock } from './circuit-historic';
import { offset } from './circuit-landscape';

export function trackSide(
  track: Track,
  scene: THREE.Scene,
  resources: Disposable[],
  batches: CircuitBatches,
) {
  const batch = new MeshBatch(),
    points = track.points;
  const start = points[0]!;
  function box(
    p: Station,
    color: number,
    x: number,
    h: number,
    s: number,
    w: number,
    y: number,
    l: number,
  ) {
    const geo = new THREE.BoxGeometry(w, y, l);
    geo.rotateY(Math.atan2(-p.rz, p.rx));
    batch.add(geo.translate(...offset(p, x, h, s)), color);
  }
  const navy = 0x192c40,
    white = 0xe8e9e3,
    red = 0xd63228,
    steel = 0x737c82,
    glass = 0x31576b;
  function paint(p: Station, x: number, h: number, d: number, w: number, l: number, tint: number) {
    batch.quad(
      tint,
      offset(p, x - w / 2, h, d),
      offset(p, x + w / 2, h, d),
      offset(p, x + w / 2, h, d + l),
      offset(p, x - w / 2, h, d + l),
    );
  }
  for (let i = 0; i < 40; i++) {
    const x = ((i - 19.5) * start.left) / 20;
    for (let j = 0; j < 2; j++)
      paint(start, x, 0.036, j * 0.32, start.left / 20, 0.32, (i + j) % 2 ? navy : white);
  }
  const historic = track.id === 'south';
  if (historic) historicPaddock(track, box);
  else {
    const span = start.right + start.runoff + 0.65;
    for (const sign of [-1, 1]) {
      box(start, navy, span * sign, 3.25, 0, 0.65, 7.5, 1);
      box(start, red, span * sign, 2, 0, 0.82, 2, 1.1);
    }
    box(start, navy, 0, 7.3, 0, span * 2 + 1, 2.1, 1.4);
    box(start, red, 0, 8.4, 0, span * 2 + 1, 0.15, 1.6);
    box(start, navy, 0, 5.9, 0, 4.5, 0.85, 0.4);
    for (let i = -2; i <= 2; i++) box(start, 0x4bf99e, i * 0.82, 5.9, -0.24, 0.49, 0.48, 0.1);
  }
  if (track.id === 'north') {
    // T13 timing stand. The GP access and old pit bypass remain fenced off.
    for (let j = -3; j < 7; j++) {
      const p = points[(points.length + j * 2) % points.length]!;
      box(p, steel, -17, -2, 0, 10, 10, 6.6);
      for (let row = 0; row < 7; row++)
        box(p, row % 2 ? white : red, -13 - row, 3 + row * 0.56, 0, 1.2, 0.8, 6.5);
      box(p, navy, -20, 6, 0, 0.4, 7, 6.5);
      box(p, white, -16, 9.7, 0, 9, 0.28, 6.51);
      box(p, red, -11.5, 9.7, 0, 0.15, 0.42, 6.51);
    }
    for (const i of [705, 1279, 1548, 2377, 3742, 4419, 4629, 5583, 6252]) {
      const p = points[i]!;
      const r = p.right + p.runoff + 2.75;
      box(p, white, r, -1, 0, 3.2, 7, 4.6);
      box(p, glass, r, 3.15, 0, 3.18, 1.4, 4.56);
      box(p, red, r, 4.03, 0, 3.6, 0.38, 5);
      box(p, navy, r, 2.43, 0, 3.36, 0.11, 4.71);
      for (const x of [-1.52, -0.47, 0.47, 1.52])
        box(p, steel, r + x, 3.17, -2.3, 0.064, 1.42, 0.1);
      for (const z of [-2.16, -0.7, 0.7, 2.16]) box(p, steel, r - 1.6, 3.17, z, 0.1, 1.42, 0.064);
      box(p, navy, r, 1.19, -2.34, 1.02, 2.41, 0.12);
      box(p, 0xf38d2f, r + 1.06, 1.6, -2.34, 0.51, 0.79, 0.08);
      box(p, steel, r, 5.6, 0, 0.09, 3, 0.09);
      box(p, 0xffb933, r, 6.4, 0.79, 0.05, 0.85, 1.6);
    }
    for (const i of [583, 2493, 5579]) {
      const p = points[i]!;
      for (const side of [-1, 1]) {
        box(p, steel, side * 12, -4, 0, 1.2, 8, 21);
        box(p, 0x9cabb1, side * 11, 1.1, 0, 0.24, 1.9, 19);
      }
    }
  }
  if (track.id === 'gp') {
    for (let j = 0; j < 28; j++) {
      const p = points[(points.length - 3 - j * 2) % points.length]!;
      const x = j % 2 ? 3.8 : -3.8;
      paint(p, x, 0.032, 0, 2.6, 0.15, white);
      for (const side of [-1, 1]) paint(p, x + side * 1.23, 0.032, -1.1, 0.14, 1.1, white);
      paint(p, x, 0.032, -0.48, 0.6, 0.15, 0xffbf27);
    }
    // Garage bays and a cantilevered glazed hospitality deck, following the gradient.
    for (let j = -20; j < 47; j++) {
      const p = points[(points.length + j * 2) % points.length]!;
      box(p, 0x6d7578, -26, -0.42, 0, 14, 0.8, 6.6);
      box(p, 0x8e969a, -40, 2.6, 0, 17, 7.5, 6.47);
      box(p, navy, -31.42, 2.5, 0, 0.22, 4.9, 5.78);
      box(p, j % 4 === 0 ? red : steel, -31.25, 4.8, 0, 0.33, 0.6, 5.68);
      box(p, white, -30.7, 5.7, 0, 3, 0.56, 6.53);
      box(p, glass, -33, 8, 0, 5, 4.2, 6.5);
      for (let k = -3; k <= 3; k++) box(p, navy, -30.45, 8, k, 0.2, 4, 0.1);
      box(p, white, -34, 10.3, 0, 10, 0.55, 6.55);
      box(p, red, -28.95, 10.3, 0, 0.25, 0.35, 6.55);
      if (j % 7 === 0) {
        box(p, steel, -32, 12.9, 0, 0.12, 5, 0.12);
        box(p, j % 2 ? red : white, -32, 14.6, 1.2, 0.1, 1.35, 2.4);
      }
      // Opposite grandstand, alternating blocks of coloured seats and stair aisles.
      box(p, 0x778083, 26, 1.2, 0, 12, 3, 6.53);
      for (let k = 0; k < 12; k++) {
        const color =
          j % 6 === 0
            ? 0xadada5
            : (j + 24) % 12 < 6
              ? k % 2
                ? 0xcf3425
                : 0xf24b33
              : k % 2
                ? 0x334760
                : 0x486887;
        const h = 3 + k * 0.59;
        box(p, color, 22 + k, h, 0, 1.05, 0.8, 6.46);
        if (j % 6 !== 0) {
          // Short seat backs leave a visible gap between rows.
          for (let z = -2.88; z < 3.15; z += 0.64) {
            const x = 22.15 + k;
            batch.quad(
              color,
              offset(p, x, h + 0.38, z - 0.26),
              offset(p, x, h + 0.38, z + 0.26),
              offset(p, x + 0.08, h + 0.79, z + 0.24),
              offset(p, x + 0.08, h + 0.79, z - 0.24),
            );
          }
        } else {
          box(p, white, 21.5 + k, h + 0.41, 0, 0.092, 0.027, 6.44);
          box(p, steel, 22 + k, h + 0.94, 2.84, 0.052, 1.12, 0.052);
          batch.quad(
            steel,
            offset(p, 21.5 + k, h + 1.14, 2.84),
            offset(p, 22.5 + k, h + 1.73, 2.84),
            offset(p, 22.5 + k, h + 1.795, 2.84),
            offset(p, 21.5 + k, h + 1.205, 2.84),
          );
        }
      }
      box(p, navy, 34, 1.5, 0, 1, 22, 6.5);
      box(p, steel, 21.12, 3.37, 0, 0.07, 0.08, 6.58);
      if (j % 3 === 0) {
        box(p, steel, 21.12, 2.85, 0, 0.08, 1.24, 0.08);
        box(p, steel, 24, 16.11, 0, 0.094, 4, 0.094);
        box(p, j % 2 === 0 ? red : navy, 24, 17.34, 0.96, 0.12, 1.33, 1.97);
        box(p, white, 24, 17.54, 0.96, 0.13, 0.25, 1.95);
      }
      box(p, 0x50616e, 30, 14.3, 0, 19, 0.42, 6.58);
      box(p, white, 20.48, 14.25, 0, 0.35, 0.79, 6.58);
      if (j % 2 === 0) {
        box(p, steel, 33, 11.8, 0, 0.42, 6, 0.4);
        box(p, steel, 28, 13.9, 0, 14, 0.65, 0.3);
      }
    }
  }
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!,
      b = points[(i + 1) % points.length]!;
    for (const side of [-1, 1]) {
      const w = side * ((side > 0 ? a.right : a.left) + a.runoff),
        u = side * ((side > 0 ? b.right : b.left) + b.runoff);
      if (historic) {
        if (i % 2 === 0) {
          box(a, 0x503c2a, w + side * 0.08, 0.7, 0, 0.17, 1.64, 0.22);
          box(a, 0xe6e0ce, w + side * 0.08, 1.43, 0, 0.19, 0.24, 0.23);
        }
        continue;
      }
      const high = track.id === 'gp' && (i < 155 || i > points.length - 58);
      if (i % 2 === 0) {
        const height = high ? 5.4 : 2.9;
        batch.quad(
          steel,
          offset(a, w, 0, -0.075),
          offset(a, w, height, -0.075),
          offset(a, w, height, 0.075),
          offset(a, w, 0, 0.075),
        );
        batch.quad(
          0xffba40,
          offset(a, w - 0.07 * side, 1.25, -0.085),
          offset(a, w - 0.07 * side, 1.55, -0.085),
          offset(a, w - 0.07 * side, 1.55, 0.085),
          offset(a, w - 0.07 * side, 1.25, 0.085),
        );
      }
      for (const y of high ? [1.4, 2.4, 3.4, 4.4, 5.3] : [1.4, 2.85]) {
        batch.quad(
          steel,
          offset(a, w, y),
          offset(b, u, y),
          offset(b, u, y + 0.045),
          offset(a, w, y + 0.045),
        );
      }
      if (a.kerb || high) {
        const r = w - 0.09 * side,
          t = u - 0.09 * side;
        // Light lip and rubber base distinguish concrete from the flat kerb paint.
        batch.quad(
          0x302f32,
          offset(a, r, 0),
          offset(b, t, 0),
          offset(b, t, 0.145),
          offset(a, r, 0.145),
        );
        batch.quad(
          steel,
          offset(a, r, 1.19),
          offset(b, t, 1.19),
          offset(b, t + side * 0.31, 1.19),
          offset(a, r + side * 0.31, 1.19),
        );
        batch.quad(
          Math.floor(i / 2) % 2 ? white : red,
          offset(a, r, 0.145),
          offset(b, t, 0.145),
          offset(b, t, 1.19),
          offset(a, r, 1.19),
        );
      }
    }
  }
  catchFence(track, scene, resources, batches);
  signage(track, scene, resources, box);
  const geo = batch.build(),
    mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide });
  batches.add(geo, 4);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  scene.add(mesh);
  resources.push(geo, mat);
}
