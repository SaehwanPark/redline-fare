import * as THREE from 'three';
import { SeededRng } from '../shared/math';
import type { Station, Track } from '../shared/circuit/track';
import { MeshBatch, type Disposable } from './mesh-batch';
import type { CircuitBatches } from './circuit-batches';
import { offset } from './circuit-landscape';
import type { historicPaddock } from './circuit-historic';

// Stagger the reflective windows, concrete slabs, shutters and pit boards.
// The recess stays visible edge-on, even in the absence of cast shadows.
export function paddock(
  track: Track,
  batch: MeshBatch,
  box: Parameters<typeof historicPaddock>[1],
  scene: THREE.Scene,
  resources: Disposable[],
  batches: CircuitBatches,
) {
  const pane = new MeshBatch(),
    rng = new SeededRng(14276);
  const navy = 0x142336,
    silver = 0x9aa5a7,
    chalk = 0xe0e1d6,
    ember = 0xb82c20;
  const labels = document.createElement('canvas');
  labels.width = labels.height = 1024;
  const ctx = labels.getContext('2d')!;
  const labelPos: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  function number(p: Station, i: number) {
    const x = (i % 8) * 128,
      y = Math.floor(i / 8) * 96;
    ctx.fillStyle = i % 5 === 2 ? '#bb311f' : '#172b40';
    ctx.fillRect(x, y, 128, 96);
    ctx.fillStyle = '#fee09d';
    ctx.fillRect(x + 6, y + 5, 116, 5);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fcf4ea';
    ctx.font = 'italic 900 69px Arial';
    ctx.fillText(String(i + 1).padStart(2, '0'), x + 63, y + 77);
    const k = labelPos.length / 3;
    for (const [d, h] of [
      [-0.42, 3.13],
      [0.42, 3.13],
      [-0.42, 3.76],
      [0.42, 3.76],
    ] as const) {
      labelPos.push(...offset(p, -21.16, h, 2.4 + d));
      uv.push((x + (d < 0 ? 2 : 126)) / 1024, 1 - (y + (h < 3.4 ? 94 : 2)) / 1024);
    }
    indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  const points = track.points;
  for (let j = -20; j < 47; j++) {
    const p = points[(points.length + 2 * j) % points.length]!;
    const trim = [0xe8ad32, 0xd74322, 0x295480, 0x378993, 0xaeb4b8][Math.floor((j + 20) / 4) % 5]!;
    number(p, j + 20);
    // Sheltered signalling stand, counter, partition and pit-lane apron.
    box(p, navy, -21.32, 1.44, 2.38, 0.18, 4.56, 0.16);
    box(p, silver, -21.29, 3.33, 0, 0.24, 0.19, 6.39);
    box(p, trim, -21.16, 2.96, 0, 0.14, 0.19, 6.4);
    box(p, navy, -22.46, 3.88, 0, 3.32, 0.16, 6.37);
    box(p, 0x859196, -20.93, 3.97, 0, 0.27, 0.17, 6.41);
    box(p, 0x232933, -21.72, 1.38, 0, 1.03, 1.51, 6.32);
    box(p, 0xbcc7c9, -21.7, 2.18, 0, 1.32, 0.12, 6.33);
    for (const d of [-1.5, 0.39]) {
      if (rng.next() > 0.24) box(p, 0x364352, -22, 2.5, d, 0.35, 0.52, 1.14);
    }
    box(p, 0xdbc77e, -24.48, 0.012, 0, 0.13, 0.045, 6.38);
    box(p, 0xeae7d7, -28.73, 0.02, -3, 5.6, 0.052, 0.11);
    // Open bays with recessed equipment alternate with roller doors.
    box(p, chalk, -30.09, 2.23, -3.02, 2.74, 5.1, 0.4);
    box(p, trim, -29.28, 4.65, 0, 2.58, 0.32, 6.14);
    box(p, 0xc3b899, -29.3, 4.38, 0, 1.81, 0.065, 4.86);
    if ((j + 21) % 6 < 2) {
      for (let k = 0; k < 12; k++)
        box(
          p,
          k === 5 || k === 6 ? 0x354757 : 0x8d9190,
          -30.9,
          k * 0.363 + 0.171,
          0,
          0.19,
          0.326,
          5.76,
        );
    } else {
      box(p, trim, -30.61, 0.74, 1.49, 1.11, 1.41, 2.21);
      for (const h of [0.61, 0.98, 1.31]) box(p, 0x323943, -30.02, h, 1.49, 0.09, 0.091, 1.89);
      for (let k = 0; k < 3; k++)
        box(p, k % 2 ? 0x1a222a : 0x10171c, -29.64, 0.24 + 0.45 * k, -2.11, 1.33, 0.394, 1.31);
    }
    for (let k = 0; k < 6; k++) {
      const d = -3 + k,
        base = k % 2 ? 0x567b8b : 0x5d8295;
      const tint = j % 7 === 0 ? 0x294a61 : (j + k) % 9 === 0 ? 0x98a391 : base;
      pane.quad(
        tint,
        offset(p, -30.39, 6.13, d + 0.04),
        offset(p, -30.39, 6.13, d + 0.96),
        offset(p, -30.28, 9.94, d + 0.96),
        offset(p, -30.28, 9.94, d + 0.04),
      );
      box(p, silver, -30.26, 8, d, 0.114, 4.03, 0.055);
    }
    box(p, 0x152432, -30.24, 7.04, 0, 0.19, 0.108, 6.4);
    box(p, 0xbcc6cb, -29.1, 6.14, 0, 0.115, 0.117, 6.42);
    box(p, silver, -29.1, 7.14, 0, 0.093, 0.076, 6.42);
    for (const d of [-2.94, 0, 2.94]) box(p, silver, -29.12, 6.55, d, 0.069, 1.19, 0.062);
    // Broadcast box and the control room beside the timing line.
    if (j >= -6 && j < 0) {
      box(p, 0x334153, -34.2, 12.43, 0, 8.6, 4.76, 6.52);
      box(p, chalk, -32.2, 11.13, 0, 8.68, 0.72, 6.53);
      box(p, chalk, -32.2, 14.65, 0, 10.52, 0.43, 6.53);
      pane.quad(
        0x5391aa,
        offset(p, -29.83, 11.48, -3.2),
        offset(p, -29.83, 11.48, 3.2),
        offset(p, -28.06, 14.43, 3.2),
        offset(p, -28.06, 14.43, -3.2),
      );
      for (const d of [-3.16, 0, 3.16]) {
        batch.quad(
          chalk,
          offset(p, -29.78, 11.48, d - 0.061),
          offset(p, -29.78, 11.48, d + 0.061),
          offset(p, -27.99, 14.43, d + 0.061),
          offset(p, -27.99, 14.43, d - 0.061),
        );
      }
      if (j % 3 === 0) {
        box(p, navy, -34.5, 16.76, 0, 0.24, 4.97, 0.24);
        box(p, ember, -34.5, 19.21, 0, 0.36, 0.19, 0.36);
      }
    }
    if (j % 2 === 0) {
      // Triangulated roof truss and a bank of stadium lights.
      for (let k = 0; k < 6; k++) {
        const x = 21 + 2 * k,
          h = k % 2 === 0 ? 13.78 : 12.39;
        batch.quad(
          0x7b8992,
          offset(p, x, h, 0),
          offset(p, x + 2, 26.17 - h, 0),
          offset(p, x + 2, 26.17 - h + 0.16, 0),
          offset(p, x, h + 0.16, 0),
        );
      }
      box(p, 0x4c5963, 27, 12.36, 0, 12.34, 0.16, 0.19);
      box(p, navy, 20.73, 13.5, 0, 0.49, 0.72, 3.15);
      for (let k = -2; k <= 2; k++) box(p, chalk, 20.44, 13.43, k * 0.59, 0.11, 0.42, 0.44);
    }
  }
  const map = new THREE.CanvasTexture(labels);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const sign = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(labelPos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  const windows = pane.build();
  const glass = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.6,
    roughness: 0.115,
    side: THREE.DoubleSide,
  });
  for (const [geometry, material] of [
    [geo, sign],
    [windows, glass],
  ] as const) {
    batches.add(geometry, 4);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    scene.add(mesh);
    resources.push(geometry, material);
  }
  resources.push(map);
}
