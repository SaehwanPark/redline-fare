import { describe, expect, it } from 'vitest';
import { MINI_CITY_GRAPH } from '../src/data/mini-city';
import {
  classifyTurnManeuver,
  computeAnchorRoute,
  findRouteAStar,
  NavigationController,
  OFF_ROUTE_HYSTERESIS_M,
  REROUTE_COOLDOWN_SEC,
} from '../src/navigation';
import { SimEventBus } from '../src/shared/events';

describe('Dynamic A* navigation contracts', () => {
  it('classifies left, right, straight, and U-turn transitions consistently', () => {
    const northbound = MINI_CITY_GRAPH.edgeById.get('e_ns_2_2_n')!;
    const southbound = MINI_CITY_GRAPH.edgeById.get('e_ns_2_2_s')!;
    const eastbound = MINI_CITY_GRAPH.edgeById.get('e_ew_2_2_e')!;
    const westbound = MINI_CITY_GRAPH.edgeById.get('e_ew_1_2_w')!;
    const nextNorth = MINI_CITY_GRAPH.edgeById.get('e_ns_2_1_n')!;

    expect(classifyTurnManeuver(northbound, southbound)).toBe('uturn');
    expect(classifyTurnManeuver(northbound, nextNorth)).toBe('straight');
    expect(classifyTurnManeuver(northbound, eastbound)).toBe('right');
    expect(classifyTurnManeuver(northbound, westbound)).toBe('left');
  });

  it('connects every pair of curb anchors without forcing U-turns', () => {
    for (const from of MINI_CITY_GRAPH.curbAnchors) {
      for (const to of MINI_CITY_GRAPH.curbAnchors) {
        if (from.id === to.id) continue;
        const route = computeAnchorRoute(MINI_CITY_GRAPH, from.id, to.id);
        expect(route).not.toBeNull();
        expect(route!.edgeIndices.length).toBeGreaterThan(0);
        for (let i = 0; i < route!.edgeIndices.length - 1; i += 1) {
          const a = MINI_CITY_GRAPH.edges[route!.edgeIndices[i]!]!;
          const b = MINI_CITY_GRAPH.edges[route!.edgeIndices[i + 1]!]!;
          expect(classifyTurnManeuver(a, b)).not.toBe('uturn');
        }
      }
    }
  });

  it('detours around heavily congested trouble edges', () => {
    const weights = new Float32Array(MINI_CITY_GRAPH.edges.length);
    weights.fill(1.0);
    const base = computeAnchorRoute(MINI_CITY_GRAPH, 'anc_broad_south', 'anc_city_hall_n', weights);
    expect(base).not.toBeNull();
    const blockedEdgeIdx = MINI_CITY_GRAPH.edgeById.get('e_ns_2_2_n')!.index;
    expect(base!.edgeIndices).toContain(blockedEdgeIdx);

    weights[blockedEdgeIdx] = 12.0;
    const detour = computeAnchorRoute(
      MINI_CITY_GRAPH,
      'anc_broad_south',
      'anc_city_hall_n',
      weights,
    );
    expect(detour).not.toBeNull();
    expect(detour!.edgeIndices).not.toContain(blockedEdgeIdx);
  });

  it('avoids forcing a U-turn when already past an anchor on the same edge', () => {
    const edge = MINI_CITY_GRAPH.edgeById.get('e_ns_2_2_n')!;
    const res = findRouteAStar(MINI_CITY_GRAPH, edge.index, edge.index, {
      startProgressFrac: 0.85,
      goalProgressFrac: 0.4,
      includeStartEdge: true,
    });
    expect(res).not.toBeNull();
    expect(res!.edgeIndices.length).toBeGreaterThan(1);
    expect(res!.avoidedUturn).toBe(true);
    for (let i = 0; i < res!.edgeIndices.length - 1; i += 1) {
      const a = MINI_CITY_GRAPH.edges[res!.edgeIndices[i]!]!;
      const b = MINI_CITY_GRAPH.edges[res!.edgeIndices[i + 1]!]!;
      expect(classifyTurnManeuver(a, b)).not.toBe('uturn');
    }
  });

  it('applies off-route hysteresis and reroute cooldown to prevent flickering', () => {
    const bus = new SimEventBus(64);
    const nav = new NavigationController(MINI_CITY_GRAPH, bus);
    const weights = new Float32Array(MINI_CITY_GRAPH.edges.length);
    weights.fill(1.0);

    const startEdge = MINI_CITY_GRAPH.edgeById.get('e_ns_2_2_n')!;
    const lane = startEdge.lanes[0]!;
    nav.setTargetAnchor(
      'anc_city_hall_n',
      lane.startX,
      lane.startZ,
      lane.dirX,
      lane.dirZ,
      weights,
      0,
      0,
    );

    // Slight drift within hysteresis (< 18m) must NOT reroute
    nav.update(
      lane.startX + lane.rightX * (OFF_ROUTE_HYSTERESIS_M * 0.45),
      lane.startZ + lane.rightZ * (OFF_ROUTE_HYSTERESIS_M * 0.45),
      lane.dirX,
      lane.dirZ,
      10,
      weights,
      12,
      0.1,
    );
    expect(nav.getSnapshot().rerouteCount).toBe(0);

    // Far off-route before cooldown expires must NOT reroute
    nav.update(120, -90, 1, 0, 10, weights, 60, REROUTE_COOLDOWN_SEC * 0.5);
    expect(nav.getSnapshot().rerouteCount).toBe(0);

    // Far off-route after cooldown triggers exactly one non-U-turn reroute
    nav.update(120, -90, 1, 0, 10, weights, 180, REROUTE_COOLDOWN_SEC + 0.25);
    expect(nav.getSnapshot().rerouteCount).toBe(1);
    expect(nav.getSnapshot().uturnRerouteCount).toBe(0);
  });
});
