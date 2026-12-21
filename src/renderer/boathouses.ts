import { MeshStandardNodeMaterial } from 'three/webgpu';
import { texture, vec3 } from 'three/tsl';
import type { Night } from './shop-glass';
import * as THREE from 'three';
import { landmarkParts } from '../shared/landmark-parts';
import type { LandmarkDef } from '../shared/city-pack';
import { clubMap } from './boat-bays';
import { MeshBatch, type Disposable } from './mesh-batch';

type House = ReturnType<typeof landmarkParts>[number];
const fascia = 0xdfcfad;
const slate = [0x364656, 0x663b36, 0x344453, 0x485c58, 0x303844, 0x803d34];
const planks = [0x304c44, 0xb3a489, 0x863b32, 0xe2d5c0, 0x374b55, 0x61513f];

export function clubGable(i: number) {
  const pair = i % 3 === 2;
  return { pair, rise: pair ? 3.28 : i % 2 ? 3.73 : 4.56 };
}

export function sashOffset(length: number, k: number) {
  return ((142 + 148 * k - 512) * length) / 960;
}

export function roomLit(i: number, k: number, side: number) {
  return (k * 5 + i * 3 + side) % 7 < 3;
}

function windows(wall: MeshBatch, glow: MeshBatch, h: House, i: number) {
  const { width: w, height: b, z, length: l } = h;
  const level = (y: number) => (b * (464 - y)) / 416;
  for (const side of [-1, 1]) {
    const x = (side * w) / 2;
    const sill = level(192);
    for (let k = -1.5; k < 2; k++) {
      const y = level(294);
      for (const front of [true, false]) {
        const sconce = (
          batch: MeshBatch,
          color: number,
          depth: number,
          height: number,
          width: number,
          offset: number,
          rise: number,
        ) => {
          const position = (k * 286) / 960;
          if (front)
            batch.box(
              color,
              [depth, height, width],
              [x + side * offset, y + rise, z + position * l],
            );
          else
            batch.box(
              color,
              [width, height, depth],
              [position * w, y + rise, z + side * (l / 2 + offset)],
            );
        };
        sconce(wall, 0x292327, 0.52, 0.091, 0.173, 0.176, 0.344);
        sconce(wall, 0x493125, 0.346, 0.099, 0.343, 0.219, 0.228);
        sconce(wall, 0x342728, 0.284, 0.096, 0.282, 0.219, -0.218);
        sconce(glow, 0xffc574, 0.246, 0.384, 0.253, 0.219, 0);
      }
    }
    // Six banks of inset sash windows. The warm rooms vary along the row.
    for (let k = 0; k < 6; k++) {
      const center = z + sashOffset(l, k);
      wall.box(fascia, [0.29, 0.14, 2.22], [x, sill, center]);
      wall.box(0x473b37, [0.165, 0.098, 2.11], [x, sill - 0.135, center]);
      if (!roomLit(i, k, side)) continue;
      for (const half of [-1, 1])
        for (let j = 0; j < 3; j++) {
          const y = level(102 + 32 * j);
          glow.box(
            j === 2 ? 0xa96233 : 0xb67f4c,
            [0.021, 0.056 * b, 0.55],
            [x + side * 0.008, y, center + half * 0.359],
          );
        }
    }
    if (i % 2 === 0) {
      const floor = level(203);
      wall.box(0x433c33, [1.46, 0.218, 15.91], [x, floor, z]);
      for (let k = -12; k <= 12; k++)
        wall.box(0x253b43, [0.054, 0.918, 0.051], [x + side * 0.675, floor + 0.542, z + k * 0.65]);
      for (const y of [0.3, 0.952])
        wall.box(0x393637, [0.119, 0.088, 15.89], [x + side * 0.675, floor + y, z]);
    }
    wall.box(fascia, [0.34, 0.195, l + 0.214], [x, b - 0.115, z]);
    for (const end of [-1, 1]) {
      const edge = z + end * (l * 0.5 - 0.358);
      wall.box(0x423c39, [0.213, b - 2.5, 0.174], [x, (b + 2.5) / 2, edge]);
      glow.box(0xffce82, [0.079, b - 2.6, 0.086], [x + side * 0.117, (b + 2.6) / 2, edge]);
    }
  }
}

// Ridge along the x axis. A second pair of narrower gables or a lantern
// distinguishes the club buildings even against the night sky.
function roof(
  wall: MeshBatch,
  glow: MeshBatch,
  h: House,
  i: number,
  offset: number,
  span: number,
  rise: number,
) {
  const x = h.width * 0.5 + 0.615,
    z = h.z + offset,
    base = h.height;
  const run = span + 0.32,
    peak = base + rise;
  const slope = Math.hypot(run, rise);
  const pitch = Math.atan2(rise, run);
  for (const side of [-1, 1]) {
    wall.add(
      new THREE.BoxGeometry(x * 2, 0.249, slope + 0.23)
        .rotateX(side * pitch)
        .translate(0, base + rise / 2, z + (side * run) / 2),
      slate[i]!,
    );
    wall.box(0x28313a, [x * 2, 0.18, 0.19], [0, base - 0.14, z + side * run]);
    glow.box(0xffe0a4, [x * 2, 0.091, 0.118], [0, base - 0.046, z + side * (run + 0.085)]);
    const plane = (side * h.width) / 2;
    const a = [plane, base, z - side * span] as const;
    // Close the end of the roof without adding a box above the pitch.
    const b = [plane, peak, z - side * 0.047] as const;
    const d = [plane, base, z + side * span] as const;
    wall.quad(planks[i]!, a, b, [plane, peak, z + side * 0.047], d);
    for (const k of [-1, 1]) {
      const brace = (
        batch: MeshBatch,
        tint: number,
        height: number,
        depth: number,
        shift: number,
      ) =>
        batch.add(
          new THREE.BoxGeometry(depth, height, slope + 0.26)
            .rotateX(k * pitch)
            .translate(side * (x + shift), base + rise / 2, z + (k * run) / 2),
          tint,
        );
      brace(wall, fascia, 0.341, 0.226, 0);
      brace(glow, 0xffe6b5, 0.094, 0.09, 0.126);
    }
    const y = base + rise * 0.38;
    for (const [r, color, shift] of [
      [0.222, fascia, 0.094],
      [0.176, 0x22333f, 0.136],
    ] as const)
      wall.add(
        new THREE.CylinderGeometry(r * rise, r * rise, 0.2, 20)
          .rotateZ(Math.PI / 2)
          .translate(plane + side * shift, y, z),
        color,
      );
    wall.box(fascia, [0.069, rise * 0.35, 0.066], [plane + side * 0.254, y, z]);
    wall.box(fascia, [0.069, 0.066, rise * 0.35], [plane + side * 0.254, y, z]);
  }
  wall.box(0x354451, [x * 2 + 0.416, 0.211, 0.284], [0, peak + 0.073, z]);
}

function tower(wall: MeshBatch, glow: MeshBatch, h: House, i: number) {
  const x = h.width * 0.279,
    z = h.z,
    y = h.height + 3.6;
  wall.box(fascia, [2.29, 3.19, 2.29], [x, y, z]);
  for (const side of [-1, 1]) {
    wall.box(0x383130, [2.31, 1.48, 0.56], [x, y + 0.43, z + side * 0.399]);
    wall.box(0x383130, [0.56, 1.48, 2.31], [x + side * 0.399, y + 0.43, z]);
  }
  glow.box(0xfed49b, [2.85, 0.123, 2.85], [x, y + 1.56, z]);
  wall.add(
    new THREE.ConeGeometry(2.064, 2.84, 4).rotateY(Math.PI * 0.25).translate(x, y + 3.02, z),
    slate[i]!,
  );
  wall.box(0x645442, [0.095, 1.216, 0.095], [x, y + 4.79, z]);
}

// Only the vertical faces of the original solid receive an elevation.
// Cornices, roof geometry and windows sample the white strip in the atlas.
export function clubGeometry(lm: LandmarkDef, glow: MeshBatch) {
  const wall = new MeshBatch();
  const houses = landmarkParts(lm);
  const ends = houses.map(({ width, height, length, z }) => {
    wall.box(0xffffff, [width, height, length], [0, height / 2, z]);
    return wall.vertexCount;
  });
  for (const [i, h] of houses.entries()) {
    const { pair, rise } = clubGable(i);
    for (const side of pair ? [-1, 1] : [0]) {
      const span = h.length / (pair ? 4 : 2);
      roof(wall, glow, h, i, side * span, span, rise);
    }
    if (i === 1 || i === 4) tower(wall, glow, h, i);
    windows(wall, glow, h, i);
    const x = -h.width * 0.326;
    wall.box(0x874633, [1.02, 4.6, 1.17], [x, h.height + 2, h.z - h.length * 0.28]);
    wall.box(0x462c2a, [1.31, 0.24, 1.44], [x, h.height + 4.31, h.z - h.length * 0.28]);
  }
  const apronStart = wall.vertexCount;
  for (const h of houses) {
    const x = h.width / 2,
      a = h.z - 13,
      b = h.z + 13;
    wall.quad(0xffffff, [x, 0.009, a], [x, 0.009, b], [x + 5.7, 0.009, b], [x + 5.7, 0.009, a]);
  }
  const g = wall.build();
  const p = g.getAttribute('position'),
    n = g.getAttribute('normal');
  const uv = new THREE.Float32BufferAttribute(new Float32Array(p.count * 2), 2);

  let k = 0;
  for (let j = 0; j < p.count; j++) {
    if (j >= apronStart) {
      const h = houses[Math.floor((j - apronStart) / 6)]!;
      uv.setXY(
        j,
        0.5 + (0.96 * (p.getZ(j) - h.z)) / 26,
        1 - (1536 + (388 * (p.getX(j) - h.width / 2)) / 5.7) / 2048,
      );
      continue;
    }
    if (j === ends[k]) k++;
    if (k === houses.length || Math.abs(n.getY(j)) > 0.5) {
      uv.setXY(j, 0.5, 0.022);
      continue;
    }
    const h = houses[k]!;
    const u = Math.abs(n.getX(j)) > 0.5 ? (p.getZ(j) - h.z) / h.length : p.getX(j) / h.width;
    const v = p.getY(j) / h.height;
    uv.setXY(
      j,
      ((k % 2) * 1024 + 512 + 960 * u) / 2048,
      1 - (Math.floor(k / 2) * 512 + 464 - 416 * v) / 2048,
    );
  }
  g.setAttribute('uv', uv);
  return g;
}

export function boathouses(
  lm: LandmarkDef,
  glow: MeshBatch,
  resources: Disposable[],
  night: Night,
) {
  const g = clubGeometry(lm, glow);
  const map = clubMap();
  const options = { vertexColors: true, map, roughness: 0.768 };
  const mat = night
    ? new MeshStandardNodeMaterial(options)
    : new THREE.MeshStandardMaterial(options);
  if (night && mat instanceof MeshStandardNodeMaterial)
    mat.emissiveNode = vec3(0.568, 0.23, 0.064).mul(texture(map).a.oneMinus()).mul(night);
  resources.push(mat, map);
  return new THREE.Mesh(g, mat);
}
