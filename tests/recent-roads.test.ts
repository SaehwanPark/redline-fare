import { expect, it } from 'vitest';
import { RecentRoads } from '../src/core/recent-roads';
import { PHILLY_GRAPH as graph } from '../src/data/philly-city';
import { sessionSeed } from '../src/session-seed';

it('retains the partial length of a directed road for three completed rides', () => {
  const history = new RecentRoads(graph);
  const edge = graph.edges.find((e) => e.oppositeEdgeIndex >= 0 && e.lengthM > 40)!;
  for (let s = 0; s < edge.lengthM / 2; s++)
    history.mark(edge.index, edge.startX + edge.dirX * s, edge.startZ + edge.dirZ * s);
  history.settle();
  expect(history.overlap([edge.index], 0, 0.4)).toBeCloseTo(1);
  expect(history.overlap([edge.index], 0.7, 1)).toBe(0);
  expect(history.overlap([edge.oppositeEdgeIndex], 0, 1)).toBe(0);
  history.settle();
  history.settle();
  expect(history.overlap([edge.index], 0, 1)).toBeGreaterThan(0.4);
  history.settle();
  expect(history.overlap([edge.index], 0, 1)).toBe(0);
  history.mark(edge.index, edge.startX, edge.startZ);
  history.reset();
  expect(history.overlap([edge.index], 0, 1)).toBe(0);
});

it('accepts reproducible browser seed endpoints including zero', () => {
  for (const seed of [0, 20261219, 4294967295]) expect(sessionSeed(String(seed))).toBe(seed);
});
