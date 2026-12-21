import * as THREE from 'three';
import type { Track } from '../shared/circuit/track';
import { offset } from './circuit-landscape';
import type { historicPaddock } from './circuit-historic';
import type { Disposable, Point } from './mesh-batch';

// Use one opaque atlas for all three scales. The tiny inset prevents a
// neighbouring sign bleeding across the edge as the mip level changes.
export function signage(
  track: Track,
  scene: THREE.Scene,
  resources: Disposable[],
  box: Parameters<typeof historicPaddock>[1],
) {
  const historic = track.id === 'south',
    pole = historic ? 0x563b24 : 0x6c7a82;
  const canvas = document.createElement('canvas');
  const size = 1024;
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  function label(a: Point, b: Point, h: number, x: number, y: number, w: number, height: number) {
    const i = positions.length / 3;
    positions.push(...a, ...b, a[0], a[1] + h, a[2], b[0], b[1] + h, b[2]);
    const l = (x + 1.5) / size,
      r = (x + w - 1.5) / size,
      t = 1 - (y + 1.5) / size,
      d = 1 - (y + height - 1.5) / size;
    uv.push(l, d, r, d, l, t, r, t);
    indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
    // An approaching driver sees the number. The reverse view and adjacent
    // turns see a separate blank chassis with two horizontal fixing rails.
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      scale = 0.047 / Math.hypot(dx, dz);
    for (let k = 0; k < 4; k++) {
      const p = k % 2 ? b : a;
      positions.push(p[0] + dz * scale, p[1] + (k < 2 ? 0 : h), p[2] - dx * scale);
      uv.push(k % 2 ? 0.996 : 0.505, k < 2 ? 0.005 : 0.121);
    }
    indices.push(i + 4, i + 6, i + 5, i + 6, i + 7, i + 5);
    for (const [first, second] of [
      [0, 1],
      [1, 3],
      [3, 2],
      [2, 0],
    ] as const) {
      const j = positions.length / 3;
      for (const k of [second, first, first + 4, second + 4]) {
        const t = (i + k) * 3;
        positions.push(positions[t]!, positions[t + 1]!, positions[t + 2]!);
        uv.push(0.58, 0.056);
      }
      indices.push(j, j + 1, j + 2, j, j + 2, j + 3);
    }
  }
  const dark = historic ? '#20483e' : '#132337',
    paper = historic ? '#fff5da' : '#fff',
    accent = historic ? '#f2cb81' : '#ffce36';
  g.fillStyle = dark;
  g.fillRect(0, 0, size, size);
  g.fillStyle = accent;
  g.fillRect(0, 0, 85, 128);
  g.fillRect(939, 0, 85, 128);
  g.font = historic ? 'bold 92px Georgia' : 'italic 900 94px Arial';
  g.textAlign = 'center';
  g.fillStyle = paper;
  g.fillText(historic ? 'START    ◆    ZIEL' : 'REDLINE   FARE', 512, 98);
  const start = track.points[0]!,
    bottom = historic ? 5.94 : 6.32;
  label(offset(start, -8, bottom, -0.75), offset(start, 8, bottom, -0.75), 1.95, 0, 0, 1024, 128);
  g.fillRect(0, 128, 256, 384);
  g.font = historic ? 'bold 108px Georgia' : '900 114px Arial';
  g.fillStyle = dark;
  for (let i = 0; i < 3; i++) g.fillText(String(150 - i * 50), 128, 128 * i + 232);
  let last = -200;
  const points = track.points,
    n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[i]!,
      b = points[(i + 4) % n]!;
    if (a.s - last < 215 || Math.hypot(a.rx - b.rx, a.rz - b.rz) < 0.18) continue;
    last = a.s;
    const sign = a.rx * b.rz - a.rz * b.rx > 0 ? -1 : 1;
    for (let k = 0; k < 3; k++) {
      const m = points[(i + n - 47 + 16 * k) % n]!;
      // Clear the entire driveable shoulder, including the narrow hairpins.
      const y = historic ? 1.54 : 3;
      const r = sign * ((sign > 0 ? m.right : m.left) + m.runoff + 1.14);
      box(m, pole, r - sign * 0.68, -0.4, 0.11, 0.11, 2 * (y + 1.3), 0.11);
      box(m, pole, r, y + 0.03, 0.11, 2.09, 0.085, 0.11);
      label(offset(m, r - 1, y), offset(m, r + 1, y), 1.03, 0, 128 + 128 * k, 256, 128);
    }
  }
  g.font = historic ? 'bold 29px Georgia' : 'bold 29px Arial';
  g.textAlign = 'left';
  for (const [i, [name, station]] of track.landmarks.entries()) {
    if (!i || i > 27) continue;
    const m = points[Math.max(0, station - 7)]!;
    const x = 256 + ((i - 1) % 3) * 256,
      y = 128 + Math.floor((i - 1) / 3) * 42;
    g.fillStyle = accent;
    g.fillRect(x, y, 8, 42);
    g.fillStyle = paper;
    g.fillText(name, x + 14, y + 31, 230);
    const r = m.right + m.runoff;
    for (const post of [r + 0.45, r + 5.15]) box(m, pole, post, -2, 0.14, 0.16, 10.8, 0.15);
    label(offset(m, r + 0.14, 2.98), offset(m, r + 6.14, 2.98), 1, x, y, 256, 42);
  }
  g.textAlign = 'center';
  for (let km = 1; km * 1000 < track.length; km++) {
    const p = points.find((p) => p.s >= km * 1000);
    if (!p) continue;
    const x = ((km - 1) % 8) * 128,
      y = 512 + Math.floor((km - 1) / 8) * 128;
    g.fillStyle = paper;
    g.fillRect(x, y, 128, 128);
    g.font = historic ? 'bold 77px Georgia' : '900 82px Arial';
    g.fillStyle = dark;
    g.fillText(String(km), x + 64, y + 79);
    g.font = 'bold 35px Arial';
    g.fillText('km', x + 64, y + 116);
    const r = -(p.left + p.runoff) - 0.62;
    box(p, pole, r, -0.71, 0.086, 0.11, 8.5, 0.11);
    label(offset(p, r - 0.464, 2.98), offset(p, r + 0.464, 2.98), 0.928, x, y, 128, 128);
  }
  for (const [i, station] of track.sectors.entries()) {
    const p = points[station]!,
      x = i * 256;
    g.fillStyle = historic ? paper : i ? '#5ee1d6' : accent;
    g.fillRect(x, 896, 256, 128);
    g.fillStyle = dark;
    g.font = historic ? 'bold 94px Georgia' : 'italic 900 102px Arial';
    g.fillText('S' + (i + 2), x + 128, 996);
    for (const side of [-1, 1]) {
      const r = side * ((side < 0 ? p.left : p.right) + p.runoff + 1.51);
      box(p, pole, r, -1.6, 0.12, 0.13, 9.8, 0.13);
      label(offset(p, r - 1.35, 2.75), offset(p, r + 1.35, 2.75), 1.35, x, 896, 256, 128);
    }
  }
  g.fillStyle = historic ? '#77583c' : '#697076';
  g.fillRect(512, 896, 512, 128);
  for (const y of [918, 988]) {
    g.fillStyle = historic ? '#473326' : '#343e47';
    g.fillRect(514, y, 508, 12);
    g.fillStyle = historic ? '#b09268' : '#9da6aa';
    g.fillRect(514, y, 508, 3);
    for (let x = 535; x < 1024; x += 76) g.fillRect(x, y + 5, 5, 4);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial({ map: texture, side: THREE.FrontSide });
  scene.add(new THREE.Mesh(geo, mat));
  resources.push(texture, geo, mat);
}
