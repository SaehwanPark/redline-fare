import * as THREE from 'three';
import { SeededRng } from '../shared/math';
import { shopHeight, windowCount, type BlockDesign } from './block-design';
import type { Point, MeshBatch } from './mesh-batch';
import type { Placement } from './nearby-instances';
import type { Front } from './shop-glass';

const stride = { old_city: 3, parkway: 3, center_city: 4, highway: 5 };
export const masonryStride = (b: BlockDesign) => stride[b.district];

export function upperStoreys(
  b: BlockDesign,
  length: number,
  yaw: number,
  at: Front,
  trim: Placement[],
) {
  const n = windowCount(b, length);
  const grid = length / n;
  const step = masonryStride(b);
  const h = b.heightM;
  const historic = b.district === 'old_city';
  const stone = b.district === 'parkway';
  const concrete = b.district === 'highway';
  const tint = b.curtain ? 0x748595 : historic ? 0xbb9979 : stone ? 0xd3c8b0 : 0xb9b1a4;
  function band(x: number, y: number, reach: number, w: number, height: number, color: number) {
    trim.push({
      center: at(x, y, reach * 0.5 - 0.02),
      size: [w, height, reach + 0.04],
      color,
      yaw,
    });
  }
  // A sill at the second floor, an undercut beneath the parapet and
  // actual projecting piers interrupt the repeated planar window grid.
  band(0, h - 0.35, 0.32, length + 0.62, 0.18, 0x484344);
  band(0, h - 0.118, 0.49, length + 0.92, 0.25, tint);
  const floors = Math.max(2, Math.round((h - shopHeight) / (b.brick ? 3.39 : 3.89)));
  const floor = (h - shopHeight) / floors;
  if (concrete || b.curtain) {
    for (let i = 1; i < floors; i += concrete ? 2 : 4) {
      band(0, shopHeight + floor * i, 0.255, length + 0.5, concrete ? 0.415 : 0.144, tint);
    }
  } else {
    band(0, shopHeight + floor, 0.401, length + 0.75, 0.263, tint);
    band(0, shopHeight + floor - 0.204, 0.214, length + 0.37, 0.134, 0x584c46);
  }
  for (let i = 0; i < n; i += step) {
    const x = i * grid - length * 0.5;
    const p = historic ? 0.244 : stone ? 0.48 : b.curtain ? 0.144 : 0.306;
    const base = shopHeight + 0.24;
    const top = h - 0.39;
    band(
      x,
      (top + base) * 0.5,
      stone ? 0.464 : 0.244,
      p,
      top - base,
      historic ? b.trimColorHex : tint,
    );
    if (stone || historic) {
      band(x, base + 0.332, 0.512, p + 0.282, 0.664, tint);
      band(x, top - 0.226, 0.58, p + 0.341, 0.419, tint);
    }
    if (historic) {
      const width = Math.min(step, n - i) * grid;
      // Narrow cast-iron balconies face the first residential storey.
      if ((b.seed + i) % 4 === 0 && width > 4.8) {
        const y = shopHeight + 0.64,
          middle = x + width * 0.5;
        band(middle, y, 0.857, width - 0.62, 0.198, tint);
        const iron = 0x263139;
        const bar = (offset: number, dy: number, size: Point) =>
          trim.push({ center: at(offset, y + dy, 0.774), size, color: iron, yaw });
        bar(middle, 1.08, [width - 0.65, 0.081, 0.098]);
        bar(middle, 0.41, [width - 0.65, 0.064, 0.085]);
        for (let j = 0; j <= 10; j++)
          bar(middle + (width - 0.74) * (j / 10 - 0.5), 0.557, [0.06, 1.05, 0.066]);
        for (const s of [-1, 1])
          band(middle + s * (width - 0.74) * 0.5, y + 1.08, 0.786, 0.061, 0.081, iron);
      }
    }
  }
}

// All roof work is within the footprint. It stays in the long-range
// batch so that a vent or skyline feature never switches on at a cell edge.
export function roofline(b: BlockDesign, roofs: MeshBatch) {
  const rng = new SeededRng(b.seed * 4729);
  const h = b.heightM,
    w = b.halfWidthX * 2,
    d = b.halfLengthZ * 2;
  const piece = (geometry: THREE.BufferGeometry, tint: number) =>
    roofs.add(geometry.rotateY(b.yawRad ?? 0).translate(b.centerX, h, b.centerZ), tint);
  const box = (
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    length: number,
    tint: number,
  ) => piece(new THREE.BoxGeometry(width, height, length).translate(x, y + height / 2, z), tint);
  const main = b.colorHex,
    edge = b.trimColorHex;
  const slate = 0x4d5455;
  if (b.district === 'old_city' && h < 39) {
    const width = w / Math.max(1, Math.round(w / 10.4));
    for (let x = -w / 2 + width / 2; x < w / 2; x += width) {
      const rise = rng.range(0.42, 1.42);
      box(x, 0.4, 0, width - 0.12, rise, d - 0.184, main);
      box(x, 0.4 + rise, 0, width - 0.061, 0.147, d - 0.088, slate);
      for (const s of [-1, 1])
        if (rng.next() < 0.63) {
          const z = s * (d / 2 - 1.69);
          box(x - width * 0.27, rise + 0.4, z, 0.651, 2.42, 1.083, 0x924531);
          box(x - width * 0.27, rise + 2.74, z, 0.844, 0.271, 1.214, slate);
        }
    }
  } else if (b.district === 'parkway') {
    piece(
      new THREE.CylinderGeometry(0.75, 1, 3.673, 4)
        .rotateY(Math.PI / 4)
        .scale(w * 0.68, 1, d * 0.68)
        .translate(0, 2.31, 0),
      slate,
    );
    box(0, 4, 0, w * 0.702, 0.41, d * 0.702, 0x776e62);
  } else if (b.district === 'highway' || h < 35) {
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * w * 0.273,
        z = -d * 0.301;
      box(x, 0.5, z, 4.77, 1.242, 3.94, slate);
      box(x, 1.622, z, 4.82, 0.169, 4, 0xbdb9a7);
      piece(new THREE.CylinderGeometry(1.27, 1.43, 0.51, 10).translate(x, 1.97, z), edge);
    }
  } else {
    const stages = b.curtain ? 2 : 3;
    const height = (h * rng.range(0.102, 0.249)) / stages;
    for (let i = 0; i < stages; i++) {
      const scale = 0.827 - i * 0.191,
        y = 0.47 + i * height;
      box(0, y, 0, w * scale, height, d * scale, main);
      box(0, y + height - 0.38, 0, w * scale + 0.29, 0.401, d * scale + 0.29, edge);
    }
    const top = height * stages + 0.47;
    if (rng.next() < 0.57) {
      box(0, top, 0, 3.3, 1.563, 3.3, slate);
      piece(
        new THREE.CylinderGeometry(0.136, 0.51, 11.5, 6).translate(0, top + 7.075, 0),
        0x69737e,
      );
    }
  }
}
