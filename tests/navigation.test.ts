import { describe, expect, it } from 'vitest';
import { PHILLY_GRAPH } from '../src/data/philly-city';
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

  it('does not repeat the reroute flash when the best path remains unchanged', () => {
    const nav = new NavigationController(MINI_CITY_GRAPH, new SimEventBus(64));
    const lane = MINI_CITY_GRAPH.edgeById.get('e_ns_2_2_n')!.lanes[0]!;
    const weights = new Float32Array(MINI_CITY_GRAPH.edges.length).fill(1);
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
    nav.forceTroubleReroute(lane.startX, lane.startZ, lane.dirX, lane.dirZ, weights, 240, 2);
    expect(nav.getSnapshot().rerouteCount).toBe(0);
  });

  it('shows the exit inside the I-676 junction after the last ramp arrow has passed', () => {
    const nav = new NavigationController(PHILLY_GRAPH, new SimEventBus(64));
    const weights = new Float32Array(PHILLY_GRAPH.edges.length).fill(1);
    expect(nav.setTargetAnchor('anc_cc_city_hall_s', -754, -390, 0.49, -0.87, weights, 0, 0)).toBe(
      true,
    );
    const route = [...nav.getRouteEdgeIndices()];
    const s = nav.update(-741.52, -415.4, 0.55, -0.84, 6, weights, 100, 100 / 120);
    const exit = PHILLY_GRAPH.edges[route[1]!]!;
    const lane = exit.lanes[0]!;
    const first = s.guidePoints[0]!;
    const d = (lane.startX - first.x) * lane.dirX + (lane.startZ - first.z) * lane.dirZ;
    expect(d).toBeGreaterThan(0);
    expect(d).toBeLessThan(exit.setbackM);
    expect(first.yawRad).toBeCloseTo(lane.yawRad);
    expect(s.guidePoints.length).toBeLessThanOrEqual(64);
    expect(s.routeEdgeIndices).toEqual(route);
    expect(s.nextTurn).toBe('right');
  });

  it('keeps the Logan Square turn through the junction but detects taking a wrong exit', () => {
    const nav = new NavigationController(PHILLY_GRAPH, new SimEventBus(64));
    const weights = new Float32Array(PHILLY_GRAPH.edges.length).fill(1);
    expect(nav.setTargetAnchor('anc_pk_logan_n', -619, -607, 0, -1, weights, 0, 0)).toBe(true);
    const original = [...nav.getRouteEdgeIndices()];
    weights[PHILLY_GRAPH.anchorById.get('anc_pk_logan_n')!.edgeIndex] = 5;
    const turning = nav.update(-614, -618, 1, 0, 6, weights, 240, 2);
    expect(turning.rerouteCount).toBe(0);
    expect(turning.routeEdgeIndices).toEqual(original.slice(1));
    const missed = nav.update(-594, -618, 1, 0, 6, weights, 600, 5);
    expect(missed.rerouteCount).toBe(1);
    expect(missed.lastRerouteReason).toBe('off_route');
  });

  it('requires travel toward the opposite lane before abandoning the planned curb', () => {
    const nav = new NavigationController(PHILLY_GRAPH, new SimEventBus(64));
    const weights = new Float32Array(PHILLY_GRAPH.edges.length).fill(1);
    const curb = PHILLY_GRAPH.anchorById.get('anc_oc_5th_cobble')!;
    const street = PHILLY_GRAPH.edges[curb.edgeIndex]!;
    nav.setTargetAnchor(curb.id, 619.7, 11, 0, 1, weights, 0, 0);
    expect(nav.getRouteEdgeIndices()).toEqual([street.index]);

    // After a side impact, the car's nose faces north but it still slides south.
    const slide = nav.update(624.7, 11.1, -0.512, -0.859, 8.5, weights, 240, 2, undefined, {
      x: 6.5,
      y: 0,
      z: 5.5,
    });
    expect(slide.currentEdgeIndex).toBe(street.oppositeEdgeIndex);
    expect(slide.rerouteCount).toBe(0);
    expect(slide.routeEdgeIndices).toEqual([street.index]);
    expect(slide.distanceRemainingM).toBeLessThan(45);

    // A real change of direction on this street still needs a forward alternative.
    const departure = nav.update(622, 16, 0, -1, 6, weights, 360, 3, undefined, {
      x: 0,
      y: 0,
      z: -6,
    });
    expect(departure.rerouteCount).toBe(1);
    expect(departure.lastRerouteReason).toBe('off_route');
    expect(departure.routeEdgeIndices[0]).toBe(street.oppositeEdgeIndex);
    expect(departure.uturnRerouteCount).toBe(0);
  });

  it('keeps the first exit when a later diagonal returns to the same junction', () => {
    const nav = new NavigationController(PHILLY_GRAPH, new SimEventBus(64));
    const weights = new Float32Array(PHILLY_GRAPH.edges.length).fill(1);
    expect(nav.setTargetAnchor('anc_pk_logan_n', -455, -419.3, 1, 0, weights, 0, 0)).toBe(true);
    const original = [...nav.getRouteEdgeIndices()];
    expect(original.length).toBeGreaterThan(2);
    const crossing = nav.update(-422.36, -421.58, 0.795, -0.606, 5.5, weights, 200, 2);
    expect(crossing.routeEdgeIndices).toEqual(original);
    const turned = nav.update(-419, -436, 0, -1, 8, weights, 480, 4);
    expect(turned.routeEdgeIndices).toEqual(original.slice(1));
  });

  it('does not skip a loop just because the destination is on the opposite curb', () => {
    const nav = new NavigationController(PHILLY_GRAPH, new SimEventBus(64));
    const weights = new Float32Array(PHILLY_GRAPH.edges.length).fill(1);
    expect(nav.setTargetAnchor('anc_cc_broad_mid_s', -1, 332, 0, 1, weights, 0, 0)).toBe(true);
    const original = [...nav.getRouteEdgeIndices()];
    expect(original.length).toBeGreaterThan(1);
    const passing = nav.update(4, 361, 0, 1, 8, weights, 240, 2);
    expect(passing.rerouteCount).toBe(0);
    expect(passing.routeEdgeIndices).toEqual(original);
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
