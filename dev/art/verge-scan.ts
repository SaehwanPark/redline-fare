import assert from 'node:assert/strict';
import type { Track } from '../../src/shared/circuit/track';
import type { Plant } from '../../src/renderer/circuit-grove';

// Predict which group will enter or leave the scene independently of the
// visibility flags. A group spans up to 5 cells and a cell is 64 m wide.
export function vergeScan(track: Track, plants: readonly Plant[]) {
  const at = (v: number) => Math.floor(v / 64);
  type Box = { minX: number; maxX: number; minZ: number; maxZ: number; count: number };
  const groups = new Map<string, Box>();
  for (const { center } of plants) {
    const x = at(center[0]),
      z = at(center[2]);
    const key = Math.floor(x / 5) + ',' + Math.floor(z / 5);
    const box = groups.get(key) ?? { minX: x, maxX: x, minZ: z, maxZ: z, count: 0 };
    box.minX = Math.min(box.minX, x);
    box.maxX = Math.max(box.maxX, x);
    box.minZ = Math.min(box.minZ, z);
    box.maxZ = Math.max(box.maxZ, z);
    box.count++;
    groups.set(key, box);
  }
  const visible = (g: Box, x: number, z: number) =>
    x + 2 >= g.minX && x - 2 <= g.maxX && z + 2 >= g.minZ && z - 2 <= g.maxZ;
  const rows = [];
  for (const [i, a] of track.points.entries()) {
    const b = track.points[i + 1];
    if (!b) continue;
    for (const axis of ['x', 'z'] as const) {
      const across = axis === 'x' ? 'z' : 'x';
      const d = b[axis] - a[axis];
      if (Math.abs(d) < 1.68 || at(a[axis]) === at(b[axis])) continue;
      const line = Math.max(at(a[axis]), at(b[axis])) * 64;
      const t = (line - a[axis]) / d;
      const s = a.s + t * (b.s - a.s);
      const orthogonal = a[across] + t * (b[across] - a[across]);
      // A single transverse edge must be the only change over seven ticks.
      if (Math.abs(orthogonal - Math.round(orthogonal / 64) * 64) < 2) continue;
      const beforeX = axis === 'x' ? at(line) - 1 : at(orthogonal);
      const beforeZ = axis === 'z' ? at(line) - 1 : at(orthogonal);
      const afterX = axis === 'x' ? beforeX + 1 : beforeX;
      const afterZ = axis === 'z' ? beforeZ + 1 : beforeZ;
      let instances = 0,
        meshes = 0;
      for (const g of groups.values()) {
        if (visible(g, beforeX, beforeZ) === visible(g, afterX, afterZ)) continue;
        instances += g.count;
        meshes++;
      }
      rows.push({ s, axis, meshes, instances });
    }
  }
  rows.sort((a, b) => b.instances - a.instances || a.s - b.s);
  assert(rows[0] && rows[0].instances > 0);
  return { groups: groups.size, passed: rows.filter((r) => r.instances > 0).length, rows };
}
