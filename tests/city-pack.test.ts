import { describe, expect, it } from 'vitest';
import { PHILLY_CITY_PACK, PHILLY_GRAPH } from '../src/data/philly-city';
import { computeAnchorRoute } from '../src/navigation';
import { fillActiveChunkIndices3x3, worldToChunkCoord } from '../src/shared/city-pack';

describe('Philadelphia 2x2km City Data Pack', () => {
  it('stays within SSOT node/edge/landmark/chunk budgets', () => {
    expect(PHILLY_GRAPH.nodes.length).toBeGreaterThanOrEqual(150);
    expect(PHILLY_GRAPH.nodes.length).toBeLessThanOrEqual(400);
    expect(PHILLY_GRAPH.edges.length).toBeGreaterThanOrEqual(500);
    expect(PHILLY_GRAPH.edges.length).toBeLessThanOrEqual(1000);
    expect(PHILLY_CITY_PACK.chunkSizeM).toBe(200);
    expect(PHILLY_CITY_PACK.gridCount).toBe(10);
    expect(PHILLY_CITY_PACK.chunks.length).toBe(100);
    expect(PHILLY_CITY_PACK.landmarks.length).toBe(6);
    expect(PHILLY_CITY_PACK.potholes.length).toBeGreaterThanOrEqual(20);
  });

  it('connects all 4 districts and every curb anchor pair cleanly', () => {
    const districts = new Set(PHILLY_GRAPH.edges.map((e) => e.district));
    expect(districts.has('center_city')).toBe(true);
    expect(districts.has('parkway')).toBe(true);
    expect(districts.has('old_city')).toBe(true);
    expect(districts.has('highway')).toBe(true);

    const anchors = PHILLY_GRAPH.curbAnchors;
    for (let i = 0; i < anchors.length; i += 1) {
      for (let j = 0; j < anchors.length; j += 1) {
        if (i === j) continue;
        const route = computeAnchorRoute(PHILLY_GRAPH, anchors[i]!.id, anchors[j]!.id);
        expect(route).not.toBeNull();
        const a = anchors[i]!.pos;
        const b = anchors[j]!.pos;
        expect(route!.totalDistanceM + 0.01).toBeGreaterThanOrEqual(
          Math.hypot(a.x - b.x, a.z - b.z),
        );
      }
    }
  });

  it('keeps every lane clear of buildings including diagonal ramps', () => {
    for (const edge of PHILLY_GRAPH.edges) {
      for (const lane of edge.lanes) {
        for (const b of PHILLY_GRAPH.buildings) {
          const halfX = b.halfWidthX + edge.laneWidthM / 2;
          const halfZ = b.halfLengthZ + edge.laneWidthM / 2;
          if (
            Math.abs((lane.startX + lane.endX) / 2 - b.centerX) >
              halfX + Math.abs(lane.endX - lane.startX) / 2 ||
            Math.abs((lane.startZ + lane.endZ) / 2 - b.centerZ) >
              halfZ + Math.abs(lane.endZ - lane.startZ) / 2
          )
            continue;
          const distance = Math.abs(
            (b.centerX - lane.startX) * lane.rightX + (b.centerZ - lane.startZ) * lane.rightZ,
          );
          expect(distance, edge.id + ' / ' + b.id).toBeGreaterThan(
            halfX * Math.abs(lane.rightX) + halfZ * Math.abs(lane.rightZ),
          );
        }
      }
    }
  });

  it('clamps 3x3 chunk neighborhood to <= 9 chunks across map bounds', () => {
    const out: number[] = [];
    const corner = worldToChunkCoord(-1000, -1000, 1000, 200, 10);
    expect(corner).toEqual({ cx: 0, cz: 0 });
    expect(fillActiveChunkIndices3x3(-990, -990, 1000, 200, 10, out)).toBe(4);
    expect(fillActiveChunkIndices3x3(0, 0, 1000, 200, 10, out)).toBe(9);
    expect(fillActiveChunkIndices3x3(990, 990, 1000, 200, 10, out)).toBe(4);
  });
});
