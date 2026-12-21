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
export function historicPaddock({ points }: Track, box: Box) {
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
    for (let k = 0; k < 6; k++)
      box(p, k % 2 ? cream : red, -16.35, 3.65, -2.66 + k * 1.07, 3.96, 0.23, 1.07);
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
    // Unroofed wooden bleachers opposite the garages.
    box(p, 0x685744, 20, -3, 0, 9, 9, 6.52);
    for (let k = 0; k < 8; k++) {
      box(p, k % 2 ? 0x9c7753 : 0xb59471, 16 + k, 1.66 + k * 0.44, 0, 1.07, 0.5, 6.5);
    }
    box(p, pine, 24, 1.5, 0, 0.35, 8, 6.55);
  }
  // Concrete road crossings and a low pedestrian bridge over the back straight.
  for (const i of [235, 1931, 1961]) {
    const p = points[i]!;
    for (const sign of [-1, 1]) box(p, timber, sign * 9, -1, 0, 1.4, 15, 4);
    box(p, i === 1961 ? timber : 0xb2a993, 0, 6.5, 0, 26, 1.04, 4.2);
    for (const y of [7.2, 8.05]) box(p, pine, 0, y, -2, 26, 0.12, 0.12);
    for (let k = -12; k <= 12; k += 2) box(p, pine, k, 7.55, -2, 0.12, 1.1, 0.12);
  }
  // Tied straw bales on the outside of the slower bends.
  for (const i of [190, 492, 665, 1135, 1245, 1784, 2292]) {
    for (let j = -12; j < 12; j++) {
      const p = points[i + j]!;
      const sign = p.bank < 0 ? -1 : 1;
      const x = sign * (p.right + p.runoff + 0.39);
      box(p, j % 2 ? 0xd5a751 : 0xc69747, x, 0.7, 0, 0.85, 1.44, 3.18);
      for (const z of [-0.9, 0.9]) box(p, timber, x, 0.7, z, 0.9, 1.5, 0.06);
    }
  }
}
