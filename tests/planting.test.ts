import { expect, it } from 'vitest';
import { PHILLY_WORLD_LAYOUT } from '../src/data/philly-city';
import { footprints } from '../src/renderer/root-beds';
import { sidewalk, type Placement } from '../src/shared/street-border';

const layout = PHILLY_WORLD_LAYOUT.street!;

function bed(x: number) {
  const slab = (z: number): Placement => ({
    center: [0, sidewalk.height / 2, z],
    yaw: 0,
    color: 0xffffff,
    size: [sidewalk.width, sidewalk.height, 5],
  });
  const at = layout.trees[0]!;
  return footprints({
    ...layout,
    benches: [],
    trees: [{ ...at, center: [x, 0, 0] }],
    borders: { ...layout.borders, props: [slab(-2.5), slab(2.5)] },
  });
}

it('clips the same well to both sides of a sidewalk seam and to the pavement lip', () => {
  const g = bed(1);
  const p = g.getAttribute('position'),
    uv = g.getAttribute('uv');
  const boundary: number[] = [];
  for (let i = 0; i < p.count; i++) {
    expect(p.getX(i)).toBeLessThanOrEqual(sidewalk.width / 2 + 1e-6);
    expect(p.getY(i)).toBeCloseTo(sidewalk.height + 0.003);
    if (p.getZ(i) === 0) boundary.push(uv.getY(i));
  }
  expect(boundary).toEqual([0.75, 0.75, 0.75, 0.75]);
  g.dispose();
});

it('places soil on the ground with no raised metal sliver beside the outermost slab', () => {
  const g = bed(sidewalk.width / 2 + 0.4);
  g.computeBoundingBox();
  expect(g.boundingBox!.min.y).toBeCloseTo(0.014, 5);
  expect(g.boundingBox!.max.y).toBeCloseTo(0.014, 5);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) expect(uv.getX(i)).toBeGreaterThan(0.5);
  g.dispose();
});
