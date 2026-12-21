import type { MeshBatch } from './mesh-batch';
import type { Track } from '../shared/circuit/track';
import type { historicPaddock } from './circuit-historic';
import { SeededRng } from '../shared/math';
import { offset, historicSpans, spanRadius, spanHeight } from './circuit-location';

// Two masonry spans and a timber footbridge. The approaches taper into
// the hills, with their lower edges buried beneath the cut on either side.
export function overpasses(
  track: Track,
  box: Parameters<typeof historicPaddock>[1],
  batch: MeshBatch,
) {
  const rng = new SeededRng(67518);
  for (const index of historicSpans) {
    const p = track.points[index]!;
    const timber = index === 1961;
    const steel = 0x2d4842,
      ash = 0xb7ad99,
      oak = 0x654831,
      peat = 0x423428;
    const girder = timber ? oak : ash;
    const rim = timber ? peat : 0x78766e;
    const half = spanRadius(index);
    // Abutments, stone courses and a return face along each hillside.
    for (const side of [-1, 1]) {
      const wall = 9.74 * side;
      box(p, 0x49443c, wall, -0.91, 0, 4.98, 13.82, 2 * half + 0.16);
      for (let row = 0; row < 11; row++) {
        const h = 0.32 + 0.514 * row;
        for (let k = 0; k < 4; k++) {
          const x = side * (7.795 + 1.285 * k + (row % 2) * 0.12);
          const shade = [0x857e6d, 0x978d7a, 0xb6ab94, 0x887d69, 0xa3977e][
            Math.floor(rng.next() * 5)
          ]!;
          for (const face of [-1, 1])
            box(p, shade, x, h, face * (half + 0.12), 1.251, 0.475, rng.range(0.094, 0.137));
        }
        box(p, row % 3 ? 0x867b67 : 0x877e73, side * 7.21, h, 0, 0.18, 0.483, 2 * half + 0.22);
      }
      box(p, rim, side * 9.74, 5.91, 0, 5.39, 0.4, 2 * half + 0.55);
      box(p, ash, side * 9.74, 1.05, 0, 5.475, 0.22, 2 * half + 0.675);
      // Return the retaining wall along each approach. The cap steps
      // down onto the grass, and the last course disappears into the ditch.
      for (const direction of [-1, 1]) {
        for (let k = 0; k < 12; k++) {
          const z = (half + 0.52 + 0.99 * k) * direction;
          const top = 6.86 - 0.68 * k;
          box(p, 0x484435, side * 11.97, (top - 4) / 2, z, 0.84, top + 4, 1.01);
          box(p, 0xa5977d, side * 11.95, top, z, 1.02, 0.22, 1.04);
          for (let q = 0; q < 13 - k; q++)
            box(
              p,
              [0x716958, 0x817662, 0x97896b, 0x766852][(q * 7 + k * 3) % 4]!,
              side * 11.53,
              top - 0.36 - q * 0.58,
              z,
              0.16,
              0.54,
              0.952,
            );
        }
      }
      for (let j = 0; j < 10; j++) {
        const r = 11.85 + 3 * j;
        const left = r * side,
          right = (r + 3) * side;
        const a = spanHeight(3 * j),
          b = spanHeight(3 * j + 3);
        batch.quad(
          0x847960,
          offset(p, left, a, -half),
          offset(p, left, a, half),
          offset(p, right, b, half),
          offset(p, right, b, -half),
        );
        for (const direction of [-1, 1]) {
          const z = half * direction;
          const board = (dx: number, h: number, extra = 0) =>
            offset(p, side * dx, h, z + direction * extra);
          batch.quad(
            rim,
            board(r, a, 0.06),
            board(r, a - 0.42, 0.06),
            board(r + 3, b - 0.42, 0.06),
            board(r + 3, b, 0.06),
          );
          box(p, steel, left, a + 0.49, z, 0.13, 1.21, 0.13);
          batch.quad(
            steel,
            board(r, a + 1),
            board(r, a + 0.88),
            board(r + 3, b + 0.88),
            board(r + 3, b + 1),
          );
        }
      }
    }
    // Weathered fascia and a second, recessed beam catch the daylight
    // on the underside. Keep the clear opening above 5.5 metres.
    box(p, rim, 0, 6.49, 0, 24.1, 1.03, 2 * half);
    for (const z of [-half + 0.06, 0, half - 0.06]) box(p, 0x383632, 0, 5.92, z, 15.15, 0.39, 0.26);
    for (const face of [-1, 1]) {
      const z = half * face;
      for (let k = 0; k < 12; k++) {
        const x = 2 * k - 11;
        box(
          p,
          timber ? (k % 2 ? 0x604531 : 0x765943) : k % 2 ? 0xb1a795 : 0xada692,
          x,
          6.46,
          z,
          1.982,
          0.86,
          0.11,
        );
        box(p, rim, x - 0.97, 6.46, z + 0.073 * face, 0.075, 0.87, 0.067);
        if (timber)
          for (const y of [6.24, 6.52, 6.8])
            box(p, peat, x, y, z + face * 0.068, 1.91, 0.03, 0.034);
        else
          for (const y of [6.24, 6.75])
            for (const end of [-1, 1])
              box(p, 0x4a463c, x + 0.78 * end, y, z + face * 0.064, 0.064, 0.063, 0.037);
      }
      box(p, girder, 0, 7.02, z, 24, 0.23, 0.37);
      box(p, rim, 0, 5.985, z, 24.1, 0.14, 0.34);
      for (const y of [7.31, 8.08]) box(p, steel, 0, y, z, 24, 0.12, 0.12);
      for (let k = -12; k <= 12; k += 2) {
        box(p, steel, k, 7.55, z, 0.12, 1.16, 0.135);
        if (k === 12) continue;
        for (const direction of [1, -1]) {
          const a = direction === 1 ? 7.27 : 7.99,
            b = 15.26 - a;
          batch.quad(
            steel,
            offset(p, k, a, z),
            offset(p, k + 2, b, z),
            offset(p, k + 2, b + 0.083, z),
            offset(p, k, a + 0.083, z),
          );
        }
      }
    }
  }
}
