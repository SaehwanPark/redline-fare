import { expect, it } from 'vitest';
import { PHILLY_GRAPH as graph, PHILLY_WORLD_LAYOUT as layout } from '../src/data/philly-city';
import { skylineGeometry } from '../src/renderer/city-skyline';
import { highwayShoulders } from '../src/renderer/roadway';
import { civicHall } from '../src/renderer/civic-hall';
import { MeshBatch } from '../src/renderer/mesh-batch';

it('keeps every triangle of the skyline and scenic crossing beyond one of the city boundaries', () => {
  const geometry = skylineGeometry(layout.halfExtentM, layout.waterZones![0]!);
  const p = geometry.getAttribute('position');
  // This draw mixes steel (0) and facades (1) using a float shader input.
  const layer = geometry.getAttribute('building');
  expect(layer.array).toBeInstanceOf(Float32Array);
  expect(layer.count).toBe(p.count);
  const split = layer.array.indexOf(0);
  expect(split).toBeGreaterThan(0);
  expect(split % 3).toBe(0);
  expect(layer.array.every((n, i) => n === Number(i < split))).toBe(true);
  let closest = Infinity;
  for (let i = 0; i < p.count; i += 3) {
    // Check a common half-space for each triangle. Checking just the
    // vertices would allow a triangle to cut across the playable corner.
    let outside = -Infinity;
    for (const s of [-1, 1]) {
      outside = Math.max(
        outside,
        Math.min(s * p.getX(i), s * p.getX(i + 1), s * p.getX(i + 2)),
        Math.min(s * p.getZ(i), s * p.getZ(i + 1), s * p.getZ(i + 2)),
      );
    }
    closest = Math.min(closest, outside);
  }
  expect(closest).toBeGreaterThan(layout.halfExtentM + 8);
  geometry.dispose();
});

it('carries both highway shoulders past the ramps on the uninterrupted side only', () => {
  const paint = highwayShoulders(graph);
  expect(paint.filter((p) => p.size[2] > 1)).toHaveLength(2);
  for (const mark of paint) {
    const [x, , z] = mark.center;
    const ramps = graph.edges.filter(
      (e) => e.id.includes('i676_ramp') && Math.hypot(e.startX - x, e.startZ - z) < 32,
    );
    expect(ramps.length).toBeGreaterThan(0);
    for (const e of ramps) {
      const node = graph.nodes[e.fromNodeIndex]!;
      expect((x - node.x) * e.dirX + (z - node.z) * e.dirZ).toBeLessThan(0);
    }
  }
});

it('places the base of both clock towers on the exact four faces of the landmark collider', () => {
  const halls = layout.landmarks!.filter(
    (l) => l.kind === 'city_hall' || l.kind === 'independence_hall',
  );
  expect(halls).toHaveLength(2);
  for (const hall of halls) {
    const wall = new MeshBatch(),
      lights = new MeshBatch();
    civicHall(hall, wall, lights);
    const geo = wall.build();
    const p = geo.getAttribute('position');
    let area = 0,
      reach = -Infinity;
    for (let i = 0; i < p.count; i += 3) {
      const a = i,
        b = i + 1,
        c = i + 2;
      if (Math.min(p.getY(a), p.getY(b), p.getY(c)) > 2.65) continue;
      for (const j of [a, b, c])
        reach = Math.max(
          reach,
          Math.abs(p.getX(j)) - hall.halfWidthX,
          Math.abs(p.getZ(j)) - hall.halfLengthZ,
        );
      const dx = p.getX(b) - p.getX(a),
        dz = p.getZ(b) - p.getZ(a);
      const dy = p.getY(c) - p.getY(a);
      const h = p.getY(b) - p.getY(a);
      area +=
        Math.hypot(dx * dy - h * (p.getX(c) - p.getX(a)), dz * dy - h * (p.getZ(c) - p.getZ(a))) /
        2;
    }
    expect(reach).toBe(0);
    expect(area).toBeCloseTo(4 * (hall.halfWidthX + hall.halfLengthZ) * 2.72, 3);
    geo.dispose();
  }
});
