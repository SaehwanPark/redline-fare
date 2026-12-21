import { expect, it } from 'vitest';
import { PHILLY_GRAPH as graph, PHILLY_WORLD_LAYOUT as layout } from '../src/data/philly-city';
import { designBlocks, shopBays, windowCount } from '../src/renderer/block-design';
import { canopyForm, crown } from '../src/renderer/tree-canopy';

it('fills each wall with reproducible shop bays and avoids repeating the same run of awnings', () => {
  const blocks = designBlocks(graph);
  expect(blocks).toEqual(designBlocks(graph));
  let mixed = 0;
  let maxError = 0;
  let minDoorClearance = Infinity;
  let repeats = 0;
  let consecutive = 0;
  for (const block of blocks) {
    for (let side = 0; side < 4; side++) {
      const half = side % 2 === 0 ? block.halfWidthX : block.halfLengthZ;
      const row = shopBays(block, side, 16);
      const grid = (2 * half) / windowCount(block, 2 * half);
      let left = -half;
      if (new Set(row.map((shop) => shop.width)).size > 1) mixed++;
      for (const [index, shop] of row.entries()) {
        const prev = row[index - 1];
        if (prev && (prev.profile === shop.profile || prev.sign === shop.sign)) consecutive++;
        const columns = shop.width / grid;
        maxError = Math.max(
          maxError,
          Math.abs(left + shop.width / 2 - shop.offset),
          Math.abs(columns - Math.round(columns)),
        );
        left += shop.width;
        minDoorClearance = Math.min(minDoorClearance, shop.width / 2 - Math.abs(shop.door));
        if (
          index >= 2 &&
          shop.awning === row[index - 1]!.awning &&
          shop.awning === row[index - 2]!.awning
        )
          repeats++;
      }
      maxError = Math.max(maxError, Math.abs(left - half));
    }
  }
  expect(shopBays(blocks[0]!, 0, 16)).toEqual(shopBays(blocks[0]!, 0, 16));
  expect(maxError).toBeLessThan(0.00001);
  expect(minDoorClearance).toBeGreaterThan(1);
  expect(repeats).toBe(0);
  expect(consecutive).toBe(0);
  expect(mixed).toBeGreaterThan(0.9 * blocks.length * 4);
});

it('keeps every trunk on its collider with the canopy above the street', () => {
  const { trees, obstacles } = layout.street!;
  const trunks = obstacles.filter((o) => o.fixture === 'tree');
  expect(trunks.map((t) => [t.centerX, t.centerZ])).toEqual(
    trees.map((t) => [t.center[0], t.center[2]]),
  );
  const forms = new Set(trees.map((t) => canopyForm(t.district, t.seed)));
  const smallest = Math.min(...trees.map((t) => t.size[1]));
  expect(forms.size).toBeGreaterThan(2);
  for (const form of forms) {
    const geo = crown(form);
    geo.computeBoundingBox();
    expect(geo.boundingBox!.min.y * smallest).toBeGreaterThan(2.8);
    geo.dispose();
  }
});
