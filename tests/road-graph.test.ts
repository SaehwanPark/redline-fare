import { describe, expect, it } from 'vitest';
import { MINI_CITY_GRAPH } from '../src/data/mini-city';
import { evaluateSignalAspect, findNearestEdge } from '../src/shared/road-graph';
import { isSurfaceTag } from '../src/shared/surfaces';

describe('MINI_CITY_GRAPH contract', () => {
  it('forms a strongly connected 4x4 block grid across all 25 intersections', () => {
    expect(MINI_CITY_GRAPH.nodes.length).toBe(25);
    expect(MINI_CITY_GRAPH.curbAnchors.length).toBeGreaterThanOrEqual(10);

    for (const start of MINI_CITY_GRAPH.nodes) {
      const visited = new Set<number>([start.index]);
      const queue = [start.index];
      while (queue.length > 0) {
        const idx = queue.shift()!;
        const node = MINI_CITY_GRAPH.nodes[idx]!;
        for (const outEdgeIdx of node.outgoingEdgeIndices) {
          const edge = MINI_CITY_GRAPH.edges[outEdgeIdx]!;
          if (!visited.has(edge.toNodeIndex)) {
            visited.add(edge.toNodeIndex);
            queue.push(edge.toNodeIndex);
          }
        }
      }
      expect(visited.size).toBe(MINI_CITY_GRAPH.nodes.length);
    }
  });

  it('keeps valid lane geometry, surface tags, and anchor references', () => {
    for (const edge of MINI_CITY_GRAPH.edges) {
      expect(edge.lengthM).toBeGreaterThan(20);
      expect(edge.lanes.length).toBeGreaterThanOrEqual(1);
      expect(isSurfaceTag(edge.surface)).toBe(true);
      expect(edge.lanes[0]!.isCurbLane).toBe(true);
    }
    for (const anchor of MINI_CITY_GRAPH.curbAnchors) {
      expect(MINI_CITY_GRAPH.edgeById.has(anchor.edgeId)).toBe(true);
      const nearest = findNearestEdge(
        MINI_CITY_GRAPH,
        anchor.pos.x,
        anchor.pos.z,
        anchor.dirX,
        anchor.dirZ,
      );
      expect(nearest.edgeIndex).toBe(anchor.edgeIndex);
      expect(nearest.distM).toBeLessThan(1.5);
    }
  });

  it('alternates north-south and east-west signal phases cleanly', () => {
    const signalNode = MINI_CITY_GRAPH.nodes.find((n) => n.hasSignal)!;
    const nsEdge = MINI_CITY_GRAPH.edges.find(
      (e) => e.toNodeIndex === signalNode.index && Math.abs(e.dirZ) > 0.5,
    )!;
    const ewEdge = MINI_CITY_GRAPH.edges.find(
      (e) => e.toNodeIndex === signalNode.index && Math.abs(e.dirX) > 0.5,
    )!;
    const t = -signalNode.signalOffsetSec + 1.0;
    expect(evaluateSignalAspect(signalNode, nsEdge, t)).toBe('green');
    expect(evaluateSignalAspect(signalNode, ewEdge, t)).toBe('red');
    expect(evaluateSignalAspect(signalNode, nsEdge, t + signalNode.signalCycleSec * 0.5)).toBe(
      'red',
    );
    expect(evaluateSignalAspect(signalNode, ewEdge, t + signalNode.signalCycleSec * 0.5)).toBe(
      'green',
    );
  });
});

it('reuses projection buffers without changing the independently returned nearest lane', () => {
  const out = { edgeIndex: -1, laneIndex: -1, s: -1, lateral: -1, distM: -1 };
  const projection = { s: -1, lateral: -1, distSq: -1 };
  for (const anchor of MINI_CITY_GRAPH.curbAnchors) {
    const { x, z } = anchor.pos;
    const expected = findNearestEdge(MINI_CITY_GRAPH, x, z, anchor.dirX, anchor.dirZ);
    const actual = findNearestEdge(
      MINI_CITY_GRAPH,
      x,
      z,
      anchor.dirX,
      anchor.dirZ,
      undefined,
      out,
      projection,
    );
    expect(actual).toBe(out);
    expect(actual).toEqual(expected);
    expect(projection.distSq).toBeGreaterThanOrEqual(0);
    expect(expected).not.toBe(out);
  }
});
