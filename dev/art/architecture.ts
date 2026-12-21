import assert from 'node:assert/strict';
import { PHILLY_GRAPH as graph, PHILLY_WORLD_LAYOUT as layout } from '../../src/data/philly-city';
import { designBlocks, shopBays, styles, type BlockDesign } from '../../src/renderer/block-design';
import { shopRow } from '../../src/renderer/shopfronts';
import { DisplayWindows } from '../../src/renderer/shop-glass';
import { Awnings } from '../../src/renderer/shop-awning';
import type { Placement } from '../../src/shared/street-border';

// Separating axes of an axis-aligned building including the furthest
// trim, and a road deck including both approaches through the junction.
function clearance(b: BlockDesign, depth: number) {
  assert.equal(b.yawRad ?? 0, 0);
  const w = b.halfWidthX + depth,
    d = b.halfLengthZ + depth;
  let separation = Infinity;
  for (const edge of graph.edges) {
    const x = b.centerX - (edge.startX + edge.endX) / 2;
    const z = b.centerZ - (edge.startZ + edge.endZ) / 2;
    const a = edge.roadHalfWidthM,
      c = edge.lengthM / 2 + edge.setbackM + a * 0.7;
    const dx = Math.abs(edge.dirX),
      dz = Math.abs(edge.dirZ);
    const gap = Math.max(
      Math.abs(x) - w - a * dz - c * dx,
      Math.abs(z) - d - a * dx - c * dz,
      Math.abs(x * edge.dirX + z * edge.dirZ) - c - w * dx - d * dz,
      Math.abs(x * edge.rightX + z * edge.rightZ) - a - w * dz - d * dx,
    );
    separation = Math.min(separation, gap);
  }
  return separation;
}

const blocks = designBlocks(graph);
const profiles = new Map<string, number>();
let shops = 0,
  pieces = 0,
  offset = 0,
  bottom = Infinity,
  depth = 0,
  gap = Infinity;
for (const b of blocks) {
  const solid = layout.buildings!.find((o) => o.id === b.id)!;
  assert(solid);
  const outer = (x: number, z: number) =>
    Math.max(
      Math.abs(x - solid.centerX) - solid.halfWidthX,
      Math.abs(z - solid.centerZ) - solid.halfLengthZ,
    );
  let reach = 0;
  for (let side = 0; side < 4; side++) {
    const glass = new DisplayWindows(),
      covers = new Awnings(),
      trim: Placement[] = [];
    shopRow(b, side, trim, covers, glass);
    const g = glass['positions'];
    const list = shopBays(b, side, 16);
    assert.equal(g.length, 12 * list.length);
    for (const [i, s] of list.entries()) {
      assert.notEqual(s.profile, list[i - 1]?.profile);
      assert.notEqual(s.sign, list[i - 1]?.sign);
      profiles.set(s.profile, 1 + (profiles.get(s.profile) ?? 0));
      shops++;
    }
    for (let i = 0; i < g.length; i += 3)
      offset = Math.max(offset, Math.abs(outer(Math.fround(g[i]!), Math.fround(g[i + 2]!))));
    for (const coords of [covers['points'], covers['signs']]) {
      for (let i = 0; i < coords.length; i += 3) {
        reach = Math.max(reach, outer(coords[i]!, coords[i + 2]!));
        bottom = Math.min(bottom, coords[i + 1]!);
      }
    }
    for (const t of trim) {
      pieces++;
      bottom = Math.min(bottom, t.center[1] - t.size[1] / 2);
      for (const s of [-1, 1])
        for (const v of [-1, 1]) {
          const x = (t.size[0] * s) / 2,
            z = (t.size[2] * v) / 2;
          reach = Math.max(
            reach,
            outer(
              t.center[0] + x * Math.cos(t.yaw) + z * Math.sin(t.yaw),
              t.center[2] + z * Math.cos(t.yaw) - x * Math.sin(t.yaw),
            ),
          );
        }
    }
  }
  depth = Math.max(reach, depth);
  gap = Math.min(gap, clearance(b, reach));
}
const result = {
  blocks: blocks.length,
  shops,
  profiles: Object.fromEntries(profiles),
  pieces,
  offset,
  bottom,
  depth,
  gap,
};
console.log(JSON.stringify(result));
assert.equal(profiles.size, styles.length);
assert(offset < 0.0001 && bottom > 2.7 && depth < 1.8 && gap > 0);
