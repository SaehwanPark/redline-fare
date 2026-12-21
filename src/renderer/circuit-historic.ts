import { overpasses } from './circuit-overpass';
import { grandstand } from './circuit-stands';
import { SeededRng } from '../shared/math';
import { offset } from './circuit-location';
import type { MeshBatch } from './mesh-batch';
import { edge } from '../shared/circuit/ribbon';
import type { Station, Track } from '../shared/circuit/track';

type Box = (
  p: Station,
  color: number,
  x: number,
  height: number,
  distance: number,
  width: number,
  size: number,
  length: number,
) => void;

// A low timber paddock, canvas awnings and a hand-painted lap board.
export function historicPaddock(track: Track, box: Box, batch: MeshBatch) {
  const { points } = track;
  const seated = grandstand(batch, true);
  const cream = 0xf1e7c9,
    timber = 0x543b2a,
    red = 0xb83b25,
    pine = 0x234b41,
    glass = 0x3d5960;
  const start = points[0]!;
  for (const sign of [-1, 1]) {
    box(start, timber, sign * 14.7, 3.4, 0, 0.52, 8.2, 0.62);
    box(start, cream, sign * 14.7, 4.5, 0, 0.57, 2, 0.68);
    box(start, pine, sign * 14.7, 7.8, 0, 0.18, 4, 0.18);
    box(start, red, sign * 14.7, 9, 1.25, 0.06, 1.25, 2.5);
  }
  box(start, timber, 0, 7.35, 0, 30, 0.28, 0.38);
  box(start, timber, 0, 6.3, 0, 30, 0.2, 0.38);
  box(start, cream, 0, 6.9, 0, 16.2, 2.1, 0.55);
  for (let j = -16; j < 34; j++) {
    const p = points[(points.length + j * 2) % points.length]!;
    box(p, timber, -21, -3, 0, 9, 13, 6.51);
    box(p, pine, -16.4, 1.55, 0, 0.25, 3.6, 6.23);
    box(p, cream, -16.15, 3.14, 0, 0.28, 0.71, 6.35);
    box(p, timber, -14.95, 1.9, -3, 0.24, 4.1, 0.24);
    // Painted wooden stalls, canvas valance, folded shutters and
    // equipment under the awning. Each enamel number has a backing.
    const canvas = j % 5 === 0 ? pine : j % 5 === 1 ? 0xc59a4a : red;
    box(p, timber, -15.01, 2.71, -2.42, 0.18, 1.06, 1.01);
    box(p, 0x514432, -15.42, 1.08, 0, 1.94, 0.11, 6.37);
    box(p, 0xc0ab85, -15.18, 0.48, 0, 0.73, 1.09, 6.39);
    for (let k = 0; k < 6; k++) {
      const d = -2.66 + k * 1.07;
      const tint = k % 2 ? cream : canvas;
      batch.quad(
        tint,
        offset(p, -18.33, 4.01, d - 0.538),
        offset(p, -14.38, 3.41, d - 0.538),
        offset(p, -14.38, 3.41, d + 0.538),
        offset(p, -18.33, 4.01, d + 0.538),
      );
      box(p, tint, -14.41, 3.28, d, 0.08, 0.27, 1.068);
      box(p, tint, -14.42, 3.136, d, 0.08, 0.078, 0.73);
      box(p, 0x372c21, -16.22, 2.08, d, 0.23, 1.52, 0.958);
      box(p, k % 3 ? glass : 0x222c2e, -16.08, 2.16, d, 0.15, 0.84, 0.91);
      box(p, 0x6f593a, -14.8, 0.53, d, 0.044, 1.017, 0.085);
      if (k === 3 || k === 5) {
        box(p, k === 3 ? red : 0x3b4b44, -15.17, 1.31, d, 0.48, 0.37, 0.69);
        box(p, cream, -15.17, 1.42, d, 0.5, 0.04, 0.71);
      }
    }
    if (j >= -4 && j <= 1) {
      box(p, cream, -20, 5.5, 0, 8, 4.2, 6.5);
      box(p, glass, -15.94, 5.87, 0, 0.35, 2.08, 6.18);
      for (let k = -2; k <= 2; k += 2) box(p, cream, -15.73, 5.92, k, 0.08, 2.2, 0.13);
      box(p, pine, -20, 7.65, 0, 9.1, 0.36, 6.52);
    }
    if (j % 5 === 0) {
      box(p, cream, -17, 7.1, 1, 0.1, 8, 0.1);
      box(p, j % 2 ? pine : red, -17, 10.35, 2.16, 0.04, 1.23, 2.32);
    }
    // Open bleachers, stepped aisles and trestles opposite the garages.
    box(p, 0x564534, 20, -3, 0, 9, 8.77, 6.52);
    const aisle = j % 6 === 0;
    for (let k = 0; k < 8; k++) {
      const y = 1.59 + k * 0.48;
      box(p, 0x513c2b, 16 + k, y - 0.07, 0, 1.02, 0.48, 6.47);
      box(p, aisle ? 0x978878 : 0x886548, 16 + k, y + 0.14, 0, 1.07, 0.105, 6.48);
      if (!aisle) {
        box(p, k % 2 ? 0xba8b58 : 0xa37e56, 16.09 + k, y + 0.36, 0, 0.39, 0.08, 6.42);
        for (const line of [-2.83, 0, 2.83])
          box(p, timber, 16.1 + k, y + 0.25, line, 0.28, 0.29, 0.085);
        seated(p, k, j, y);
      } else {
        box(p, cream, 16.1 + k, y + 0.24, 0, 0.1, 0.035, 6.32);
        box(p, pine, 16 + k, y + 0.71, 0, 0.075, 1.15, 0.08);
        batch.quad(
          pine,
          offset(p, 15.5 + k, y + 0.99, 0),
          offset(p, 16.5 + k, y + 1.47, 0),
          offset(p, 16.5 + k, y + 1.55, 0),
          offset(p, 15.5 + k, y + 1.07, 0),
        );
      }
    }
    box(p, pine, 24, 1.5, 0, 0.35, 8, 6.55);
    box(p, cream, 24, 5.55, 0, 0.38, 0.16, 6.56);
    for (const d of [-3.1, -1.05, 1.05]) box(p, timber, 15.15, 1.61, d, 0.14, 2.31, 0.15);
    for (const y of [1.55, 2.25, 2.72]) box(p, 0xbba686, 15.08, y, 0, 0.15, 0.109, 6.52);
    if (j % 4 === 0) {
      box(p, cream, 23.69, 7.17, 1.65, 0.084, 4.66, 0.084);
      const tint = j % 8 ? red : pine;
      for (let f = 0; f < 5; f++) {
        const end = (k: number, h: number) =>
          offset(p, 23.69 + 0.22 * Math.sin(1.66 * k), 9.41 - 0.11 * k + h, 1.65 + 0.46 * k);
        batch.quad(tint, end(f, 0), end(f + 1, 0), end(f + 1, -0.46), end(f, -0.46));
        batch.quad(tint, end(f, -0.57), end(f + 1, -0.57), end(f + 1, -1.24), end(f, -1.24));
        batch.quad(cream, end(f, -0.46), end(f + 1, -0.46), end(f + 1, -0.57), end(f, -0.57));
      }
    }
  }
  overpasses(track, box, batch);
  const rng = new SeededRng(1935);
  // Tied straw bales on the outside of the slower bends.
  for (const i of [190, 492, 665, 1135, 1245, 1784, 2292]) {
    for (let j = -12; j < 12; j++) {
      const p = points[i + j]!;
      const sign = p.bank < 0 ? -1 : 1;
      const x = edge(p, sign * 4) + sign * 0.83;
      const height = rng.range(1.47, 1.65);
      box(p, 0x89643c, x, 0.52, 0, 1, 1.04, 3.16);
      for (const mid of [-0.79, 0.79]) {
        const h = height + rng.range(-0.07, 0.07);
        box(p, rng.next() > 0.49 ? 0xb98641 : 0xc79c51, x, h / 2 + 0.51, mid, 1.06, h - 1, 1.56);
        for (const d of [-0.449, 0.449]) {
          box(p, timber, x, h / 2 + 0.51, mid + d, 1.09, h - 0.95, 0.036);
          box(p, 0xc9a775, x, h + 0.054, mid + d, 0.27, 0.042, 0.119);
        }
        for (let k = 0; k < 30; k++) {
          const dz = rng.range(-0.75, 0.75);
          const y = h - rng.range(0.02, 0.46);
          const left = mid + Math.max(-0.779, dz - rng.range(0.07, 0.39));
          const right = mid + Math.min(0.779, dz + rng.range(0.07, 0.39));
          const front = x - 0.537 * sign;
          const rise = rng.range(-0.027, 0.023);
          batch.quad(
            k % 2 ? 0xd7b66b : 0x8c6432,
            offset(p, front, y, left),
            offset(p, front, y + rise, right),
            offset(p, front, y + rise + 0.012, right),
            offset(p, front, y + 0.012, left),
          );
        }
      }
    }
  }
}
