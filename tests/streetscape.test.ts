import { expect, it } from 'vitest';
import { PHILLY_GRAPH as graph, PHILLY_WORLD_LAYOUT as layout } from '../src/data/philly-city';
import { streetLayout } from '../src/renderer/street-layout';

it('keeps street furniture clear of every drive lane, stop rectangle and river', () => {
  const { trees, benches, lamps, flags } = streetLayout(graph, layout);
  for (const list of [trees, benches, lamps, flags]) expect(list.length).toBeGreaterThan(0);
  const conflicts: string[] = [];
  for (const {
    center: [x, , z],
  } of [...trees, ...benches, ...lamps]) {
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
