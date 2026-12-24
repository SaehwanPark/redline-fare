import { SeededRng } from '../shared/math';
import type { MeshBatch, Point } from './mesh-batch';
import type { relief } from './circuit-relief';

// An impression of the spa town at the foot of the pass. Grid cells stay
// outside the swept road and its cuts. These are scenery, never colliders.
export function valleyBuildings(
  field: ReturnType<typeof relief>,
  walls: MeshBatch,
  lamps: MeshBatch,
) {
  const rng = new SeededRng(3354);
  let count = 0;
  for (let x = 1140; x < 1550; x += 29)
    for (let z = -1150; z <= -836; z += 26) {
      const y = field.ground(x, z);
      if (!Number.isFinite(y) || field.closest(x, z).d < 19 || rng.next() < 0.42) continue;
      const floors = 2 + Math.floor(rng.range(0, 5)),
        w = rng.range(5.3, 11.2),
        d = rng.range(4.8, 9.7);
      const eave = y + 3 * floors;
      const tint = [0xc7b69c, 0x998270, 0xd9d4be, 0x927767, 0xb39e8f][count % 5]!;
      const slate = count % 3 ? 0x344454 : 0x645048;
      const base = y - 13;
      walls.box(tint, [2 * w, eave - base, 2 * d], [x, (base + eave) / 2, z]);
      walls.box(0x403833, [2 * w + 1.6, 0.52, 2 * d + 1.6], [x, eave, z]);
      for (const side of [-1, 1]) {
        const at = (u: number, h: number, l: number): Point => [x + u, h, z + l * side];
        walls.quad(
          slate,
          at(-w - 0.8, eave + 0.25, d + 0.8),
          at(w + 0.8, eave + 0.25, d + 0.8),
          at(w - 1.8, eave + 2.73, 0),
          at(-w + 1.8, eave + 2.73, 0),
        );
        const corner: Point = [x + side * (w + 0.8), eave + 0.25, z - d - 0.8];
        walls.quad(
          slate,
          corner,
          [corner[0], corner[1], z + d + 0.8],
          [x + side * (w - 1.8), eave + 2.73, z],
          corner,
        );
        for (let floor = 0; floor < floors; floor++) {
          const top = eave - floor * 3 - 0.7;
          walls.box(0x655448, [2 * w + 0.31, 0.2, 2 * d + 0.47], [x, top - 1.98, z]);
          for (let u = -w + 1.45; u < w - 0.8; u += 2.43) {
            const lit = rng.next() < 0.54;
            (lit ? lamps : walls).quad(
              lit ? (count % 2 ? 0xffba6a : 0xffdb9f) : 0x343d43,
              at(u - 0.85, top, d + 0.06),
              at(u + 0.85, top, d + 0.06),
              at(u + 0.85, top - 1.43, d + 0.06),
              at(u - 0.85, top - 1.43, d + 0.06),
            );
          }
          for (let u = -d + 1.9; u < d - 0.88; u += 3.5) {
            const lit = rng.next() < 0.36;
            const wall = (dy: number, dz: number): Point => [
              x + side * (w + 0.06),
              top + dy,
              z + u + dz,
            ];
            (lit ? lamps : walls).quad(
              lit ? 0xffc18f : 0x344248,
              wall(0, -0.68),
              wall(0, 0.68),
              wall(-1.38, 0.68),
              wall(-1.38, -0.68),
            );
          }
        }
      }
      count++;
    }
  return count;
}
