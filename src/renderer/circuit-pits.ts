import { catchFence } from './circuit-fence';
import type { CircuitBatches } from './circuit-batches';
import * as THREE from 'three';
import type { Track, Station } from '../shared/circuit/track';
import { MeshBatch, type Disposable, type Point } from './mesh-batch';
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
        box(p, color, 22 + k, 3 + k * 0.59, 0, 1.05, 0.8, 6.46);
      }
      box(p, navy, 34, 1.5, 0, 1, 22, 6.5);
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
        batch.quad(
          Math.floor(i / 2) % 2 ? white : red,
          offset(a, r, 0.06),
          offset(b, t, 0.06),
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

function signage(
  track: Track,
  scene: THREE.Scene,
  resources: Disposable[],
  box: Parameters<typeof historicPaddock>[1],
) {
  const historic = track.id === 'south';
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const g = canvas.getContext('2d')!;
  g.fillStyle = historic ? '#20483e' : '#132337';
  g.fillRect(0, 0, 1024, 512);
  g.fillStyle = '#ffce36';
  g.fillRect(0, 0, 85, 128);
  g.fillRect(939, 0, 85, 128);
  g.font = historic ? 'bold 92px Georgia' : 'italic 900 94px Arial';
  g.textAlign = 'center';
  g.fillStyle = '#fff';
  g.fillText(historic ? 'START    ◆    ZIEL' : 'REDLINE   FARE', 512, 98);
  g.fillStyle = '#fff';
  g.fillRect(0, 128, 1024, 384);
  g.font = '900 114px Arial';
  g.fillStyle = '#122536';
  for (let i = 0; i < 3; i++) g.fillText(String(150 - 50 * i), 128, 128 * i + 232);
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  function label(a: Point, b: Point, h: number, u: number, v: number) {
    const i = positions.length / 3;
    positions.push(...a, ...b, a[0], a[1] + h, a[2], b[0], b[1] + h, b[2]);
    uv.push(0.002, v, u, v, 0.002, v + 0.244, u, v + 0.244);
    indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  }
  const p = track.points[0]!;
  const bottomY = historic ? 5.94 : 6.32;
  label(offset(p, -8, bottomY, -0.75), offset(p, 8, bottomY, -0.75), 1.95, 0.998, 0.753);
  // The remaining atlas holds the distance and name of each section.
  g.font = 'bold 29px Arial';
  g.textAlign = 'left';
  for (const [i, [name, station]] of track.landmarks.entries()) {
    if (i === 0 || i > 27) continue;
    // Keep the placard on the approach side of the marshal's post.
    const m = track.points[Math.max(0, station - 7)]!;
    const x = 256 + ((i - 1) % 3) * 256,
      y = 128 + Math.floor((i - 1) / 3) * 42;
    g.fillStyle = historic ? '#224738' : '#15263c';
    g.fillRect(x, y, 256, 42);
    g.fillStyle = '#ffce36';
    g.fillRect(x, y, 6, 42);
    g.fillStyle = '#fff';
    g.fillText(name, x + 14, y + 31, 230);
    const r = m.right + m.runoff;
    for (const x of [r + 0.45, r + 5.15])
      box(m, historic ? 0x563b24 : 0x6c7a82, x, -2, 0.14, 0.16, 10.8, 0.15);
    const a = offset(m, r - 0.2, 2.5),
      b = offset(m, r + 5.8, 2.5);
    const k = positions.length / 3;
    positions.push(...a, ...b, a[0], a[1] + 1, a[2], b[0], b[1] + 1, b[2]);
    const left = (x + 1) / 1024,
      right = (x + 255) / 1024,
      top = 1 - (y + 1) / 512,
      bottom = 1 - (y + 41) / 512;
    uv.push(left, bottom, right, bottom, left, top, right, top);
    indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  let last = -200;
  for (let i = 0; i < track.points.length; i++) {
    const a = track.points[i]!,
      b = track.points[(i + 4) % track.points.length]!;
    if (a.s - last < 215 || Math.hypot(a.rx - b.rx, a.rz - b.rz) < 0.18) continue;
    last = a.s;
    const sign = a.rx * b.rz - a.rz * b.rx > 0 ? -1 : 1;
    for (let k = 0; k < 3; k++) {
      const m = track.points[(i + track.points.length - 47 + 16 * k) % track.points.length]!;
      const r = sign * ((sign > 0 ? m.right : m.left) + m.runoff + 0.8);
      box(m, historic ? 0x563b24 : 0x778286, r, 0, 0.15, 0.12, 4.36, 0.15);
      label(offset(m, r - 1, 1.22), offset(m, r + 1, 1.22), 1, 0.248, 0.503 - 0.25 * k);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide });
  scene.add(new THREE.Mesh(geo, mat));
  resources.push(texture, geo, mat);
}
