import { expect, it } from 'vitest';
import { PHILLY_GRAPH as graph, PHILLY_WORLD_LAYOUT as layout } from '../src/data/philly-city';

it('keeps street furniture clear of every drive lane, stop rectangle and river', () => {
  const { trees, benches, lamps, flags } = layout.street!;
  for (const list of [trees, benches, lamps, flags]) expect(list.length).toBeGreaterThan(0);
  const signals = layout.street!.signals;
  expect(signals.length).toBe(
    graph.nodes.reduce((n, node) => n + (node.hasSignal ? node.incomingEdgeIndices.length : 0), 0),
  );
  expect(new Set(signals.map((s) => s.edgeIndex)).size).toBe(signals.length);
  const conflicts: string[] = [];
  for (const {
    center: [x, , z],
  } of [
    ...trees,
    ...benches,
    ...lamps,
    ...signals.map((s) => ({ center: [s.centerX, 0, s.centerZ] as const })),
  ]) {
    for (const edge of graph.edges) {
      const dx = x - edge.startX,
        dz = z - edge.startZ;
      const along = dx * edge.dirX + dz * edge.dirZ;
      if (
        along >= -edge.setbackM &&
        along <= edge.lengthM + edge.setbackM &&
        Math.abs(dx * edge.rightX + dz * edge.rightZ) < edge.roadHalfWidthM + 0.6
      )
        conflicts.push(edge.id);
    }
    for (const stop of graph.curbAnchors) {
      const dx = x - stop.pos.x,
        dz = z - stop.pos.z;
      if (
        Math.abs(dx * stop.dirX + dz * stop.dirZ) < stop.lengthM / 2 + 4 &&
        Math.abs(dx * stop.rightX + dz * stop.rightZ) < stop.widthM / 2 + 2
      )
        conflicts.push(stop.id);
    }
    for (const river of layout.waterZones ?? []) {
      if (Math.abs(x - river.x) < river.halfWidthX && Math.abs(z - river.z) < river.halfLengthZ)
        conflicts.push(river.id);
    }
  }
  expect(conflicts).toEqual([]);
});

it('indexes each physical street fixture once per overlapping chunk, excluding flags and pass-through landmarks', () => {
  const { trees, lamps, benches, obstacles } = layout.street!;
  expect(obstacles.length).toBe(
    trees.length + lamps.length + benches.length + layout.street!.signals.length,
  );
  const fixtures = new Set(layout.walls.filter((w) => w.fixture));
  expect(obstacles.every((item) => fixtures.has(item))).toBe(true);
  const walls = new Set<number>(),
    curbs = new Set<number>();
  for (const chunk of layout.chunks!) {
    expect(new Set(chunk.wallIndices).size).toBe(chunk.wallIndices.length);
    expect(new Set(chunk.curbIndices).size).toBe(chunk.curbIndices.length);
    for (const i of chunk.wallIndices) walls.add(i);
    for (const i of chunk.curbIndices) curbs.add(i);
  }
  expect(walls.size).toBe(layout.walls.length);
  expect(curbs.size).toBe(layout.curbs.length);
  expect(
    layout
      .landmarks!.filter((l) => !l.hasCollider)
      .map((l) => l.kind)
      .sort(),
  ).toEqual(['boathouse_row', 'chinatown_gate']);
});
