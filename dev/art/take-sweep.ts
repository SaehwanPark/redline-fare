import type {} from './zip-driver';
import { streetRanges as bands } from '../../src/renderer/street-range';

// Populated in the tool process and passed as data into the unmodified ZIP.
// For foliage the fade follows the view, so also reserve 20 m behind the car.
export const fadeEnds = [
  bands.paving.end,
  bands.trim.end,
  bands.trunk.end,
  391,
  391,
  391,
  391,
  bands.furniture.end,
  bands.lamp.end,
  bands.furniture.end,
  bands.lamp.end,
  bands.pool.end,
  bands.lamp.end,
];

// Post-replay probe. No draws or simulation steps during the sweep. Tag
// the red channel of each source instance with its exact integer ordinal
// to track omissions and duplicates even for coincident pieces of trim.
export function sweepCells(ends: number[]) {
  const renderer = window.zipRenderer!;
  const focus = renderer['interpPos'];
  const layers = renderer['cityOverlays']!['nearby'];
  if (layers.length !== ends.length) throw Error('Missing street layer');
  return layers.map((layer, index) => {
    const end = ends[index]!;
    const { mesh } = layer;
    const g = mesh.geometry;
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    const wx = Math.max(Math.abs(min.x), Math.abs(max.x));
    const wy = layer['mast'] ? Math.max(Math.abs(min.y), Math.abs(max.y)) : 0;
    const wz = Math.max(Math.abs(min.z), Math.abs(max.z));
    const tiles = layer['tiles'];
    const original = tiles.map((t) => t.colors.slice());
    const entries = [];
    const matrices = mesh.instanceMatrix.array,
      colors = mesh.instanceColor!.array;
    // The lamp layer scales the submitted colours with distance. Its
    // original tint buffer still carries the temporary membership IDs.
    const ids = 'unlit' in layer && layer.unlit instanceof Float32Array ? layer.unlit : colors;
    const start = mesh.count;
    const before = matrices.slice(0, start * 16),
      tints = colors.slice(0, start * 3);
    for (const t of tiles) {
      const m = t.matrices;
      for (let i = 0; i < m.length; i += 16) {
        t.colors[(i / 16) * 3] = entries.length;
        const x = m[i + 12]!,
          z = m[i + 14]!;
        let reach = 0;
        for (const sx of [-wx, wx])
          for (const sz of [-wz, wz]) {
            const u = sx * m[i]! + sz * m[i + 8]!,
              v = sx * m[i + 2]! + sz * m[i + 10]!;
            reach = Math.max(reach, Math.hypot(u, v, wy * m[i + 5]!));
          }
        entries.push({ x, z, reach, m, i });
      }
    }
    const seen = new Uint8Array(entries.length);
    const cells = [];
    let closest = Infinity;
    for (let z = -1040; z <= 1040; z += 80)
      for (let x = -1040; x <= 1040; x += 80) {
        layer.update(x, z);
        if (mesh.count > mesh.instanceMatrix.count) throw Error('Street capacity');
        seen.fill(0);
        for (let i = 0; i < mesh.count; i++) {
          const id = ids[i * 3]!;
          const e = entries[id]!;
          if (seen[id]) throw Error('Repeated instance');
          seen[id] = 1;
          for (let k = 0; k < 16; k++)
            if (matrices[i * 16 + k] !== e.m[e.i + k]) throw Error('Shifted instance');
        }
        let gap = Infinity;
        for (let i = 0; i < entries.length; i++) {
          if (seen[i]) continue;
          const e = entries[i]!;
          const dx = Math.max(Math.abs(e.x - x) - 40, 0),
            dz = Math.max(Math.abs(e.z - z) - 40, 0);
          const d = Math.sqrt(dx * dx + dz * dz) - e.reach - end;
          if (d < gap) gap = d;
        }
        if (gap < closest) closest = gap;
        cells.push([mesh.count, Number.isFinite(gap) ? gap : null]);
      }
    for (const [i, t] of tiles.entries()) t.colors.set(original[i]!);
    layer.update(focus.x, focus.z);
    if (
      mesh.count !== start ||
      before.some((v, i) => v !== matrices[i]) ||
      tints.some((v, i) => v !== colors[i])
    )
      throw Error('Street sweep did not restore its matrices and colours');
    return {
      index,
      end,
      instances: entries.length,
      capacity: mesh.instanceMatrix.count,
      closest,
      cells,
    };
  });
}
