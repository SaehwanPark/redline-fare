import { isolatedTraffic } from '../dev/headless/traffic-fixture';
import { describe, expect, it } from 'vitest';
import { PHILLY_GRAPH } from '../src/data/philly-city';
import { MINI_CITY_GRAPH } from '../src/data/mini-city';
import { SimEventBus } from '../src/shared/events';
import { SeededRng } from '../src/shared/math';
import {
  computeIdmAcceleration,
  DEADLOCK_TIMEOUT_SEC,
  pickNpcArchetype,
  TELEGRAPH_DURATION_SEC,
  TIME_OF_DAY_PROFILES,
  TrafficManager,
} from '../src/traffic';

describe('Traffic IDM, archetypes, and deadlock contracts', () => {
  const baseParams = {
    desiredSpeedMs: 14,
    maxAccelMs2: 2.5,
    comfortDecelMs2: 3.0,
    minGapM: 2.5,
    timeHeadwaySec: 1.4,
  };

  it('accelerates on open road, cruises at desired speed, and brakes harder for closer leaders', () => {
    const accelFree = computeIdmAcceleration(5, Infinity, 0, baseParams);
    const accelCruise = computeIdmAcceleration(14, Infinity, 0, baseParams);
    const accelFar = computeIdmAcceleration(12, 35, 6, baseParams);
    const accelClose = computeIdmAcceleration(12, 6, 0, baseParams);

    expect(accelFree).toBeGreaterThan(0);
    expect(Math.abs(accelCruise)).toBeLessThan(0.05);
    expect(accelClose).toBeLessThan(accelFar);
    expect(accelClose).toBeLessThan(0);
  });

  it('matches SSOT archetype proportions and time-of-day density ordering', () => {
    expect(TELEGRAPH_DURATION_SEC).toBeGreaterThanOrEqual(1.5);
    expect(TELEGRAPH_DURATION_SEC).toBeLessThanOrEqual(2.0);
    expect(DEADLOCK_TIMEOUT_SEC).toBeGreaterThanOrEqual(8.0);
    expect(DEADLOCK_TIMEOUT_SEC).toBeLessThanOrEqual(10.0);

    expect(TIME_OF_DAY_PROFILES.evening_rush.targetNpcCount).toBeGreaterThan(
      TIME_OF_DAY_PROFILES.midday.targetNpcCount,
    );
    expect(TIME_OF_DAY_PROFILES.midday.targetNpcCount).toBeGreaterThan(
      TIME_OF_DAY_PROFILES.late_night.targetNpcCount,
    );

    const rng = new SeededRng(1234);
    const counts: Record<string, number> = {};
    const samples = 2000;
    for (let i = 0; i < samples; i += 1) {
      const arch = pickNpcArchetype(rng.next());
      counts[arch] = (counts[arch] ?? 0) + 1;
    }
    expect((counts.commuter ?? 0) / samples).toBeGreaterThan(0.55);
    expect((counts.commuter ?? 0) / samples).toBeLessThan(0.69);
    expect((counts.heavy ?? 0) / samples).toBeGreaterThan(0.1);
    expect((counts.double_parked ?? 0) / samples).toBeGreaterThan(0.06);
  });

  it('crosses the gaps between stop lines without jumping the render and collision poses', () => {
    const traffic = new TrafficManager(PHILLY_GRAPH, new SimEventBus(64));
    const rng = new SeededRng(20261219);
    traffic.reset(rng, 'evening_rush', 0, 0);
    const previous = Array.from({ length: 48 }, (_, i) => traffic.getNpcPosition(i));
    let maxStepM = 0;
    for (let tick = 0; tick < 2400; tick++) {
      traffic.step(1 / 120, tick, tick / 120, rng, 0, 0, 0, -1, 0, false);
      for (let id = 0; id < previous.length; id++) {
        const prev = previous[id];
        const current = traffic.getNpcPosition(id);
        if (prev && current)
          maxStepM = Math.max(
            maxStepM,
            Math.hypot(prev.worldX - current.worldX, prev.worldZ - current.worldZ),
          );
        previous[id] = current;
      }
    }
    expect(maxStepM).toBeGreaterThan(0.05);
    expect(maxStepM).toBeLessThan(0.5);
  });

  it('enters a junction from the new lane when the change ends on the stop line', () => {
    const traffic = new TrafficManager(PHILLY_GRAPH, new SimEventBus(64));
    const { place, lane } = isolatedTraffic(traffic, PHILLY_GRAPH, 'logan_0');
    const edge = PHILLY_GRAPH.edges[lane.edgeIndex]!;
    const source = edge.lanes[1]!;
    const npc = place(0, 'commuter', source.lengthM - 0.02, 7.5, 1);
    npc.plannedExit = PHILLY_GRAPH.edgeById.get('logan_tie_n_0_r')!.index;
    npc.targetLaneIndex = 0;
    npc.laneChangeProgress = 0.9985;
    npc.lateralOffsetFromLane =
      (lane.lateralOffsetM - source.lateralOffsetM) * npc.laneChangeProgress;
    npc.worldX += source.rightX * npc.lateralOffsetFromLane;
    npc.worldZ += source.rightZ * npc.lateralOffsetFromLane;
    const { worldX, worldZ } = npc;
    traffic.step(1 / 120, 1, 1 / 120, new SeededRng(99999), 0, 0, 0, -1, 0, false);
    expect(npc.edgeIndex).not.toBe(edge.index);
    expect(npc.s).toBeLessThan(0);
    expect(Math.hypot(npc.worldX - worldX, npc.worldZ - worldZ)).toBeLessThan(0.1);
  });

  it('defers visible retirements while parked and restores night density after looking away', () => {
    const traffic = new TrafficManager(PHILLY_GRAPH, new SimEventBus(64));
    const rng = new SeededRng(20261219);
    traffic.reset(rng, 'evening_rush', 0, 0);
    expect(traffic.getSummary().activeNpcCount).toBe(
      TIME_OF_DAY_PROFILES.evening_rush.targetNpcCount,
    );
    traffic.setTimeOfDay('late_night');
    for (let tick = 0; tick < 1440; tick++)
      traffic.step(1 / 120, tick, tick / 120, rng, 0, 0, 0, -1, 0, false);
    expect(traffic.getSummary().activeNpcCount).toBeLessThan(44);
    expect(traffic.getSummary().activeNpcCount).toBeGreaterThan(14);
    for (let tick = 1440; tick < 2880; tick++)
      traffic.step(1 / 120, tick, tick / 120, rng, 0, 0, 0, 1, 0, false);
    expect(traffic.getSummary().activeNpcCount).toBe(
      TIME_OF_DAY_PROFILES.late_night.targetNpcCount,
    );
  });

  it.each([0, 3.5])(
    'holds a real queue through two timeouts, even with %s s of override',
    (override) => {
      const traffic = new TrafficManager(PHILLY_GRAPH, new SimEventBus(64));
      const rng = new SeededRng(0);
      const { place, lane } = isolatedTraffic(traffic, PHILLY_GRAPH, 'ns_4_5_0_r');
      const front = place(0, 'commuter', 7.9, 0);
      const rear = place(1, 'commuter', 0.8, 0);
      rear.yieldOverrideSec = override;
      const holdTicks = (2 * DEADLOCK_TIMEOUT_SEC + 1) * 120;
      let minGap = Infinity;
      for (let tick = 0; tick < holdTicks + 360; tick++) {
        const distance = tick < holdTicks ? 15 : 60;
        traffic.step(
          1 / 120,
          tick,
          tick / 120,
          rng,
          lane.startX + lane.dirX * distance,
          lane.startZ + lane.dirZ * distance,
          lane.dirX,
          lane.dirZ,
          0,
          false,
        );
        minGap = Math.min(minGap, front.s - rear.s - (front.lengthM + rear.lengthM) / 2);
        if (tick === holdTicks - 1) {
          expect(rear.stuckTimerSec).toBe(0);
          expect(rear.s).toBeCloseTo(0.8);
        }
      }
      expect(minGap).toBeCloseTo(2.8);
      expect(rear.speedMs).toBeGreaterThan(1);
      expect(rear.s).toBeGreaterThan(2);
    },
  );

  it('keeps the junction clear until the outgoing queue moves', () => {
    const traffic = new TrafficManager(PHILLY_GRAPH, new SimEventBus(64));
    const rng = new SeededRng(0);
    const incoming = isolatedTraffic(traffic, PHILLY_GRAPH, 'ns_4_5_1_r');
    const outgoing = isolatedTraffic(traffic, PHILLY_GRAPH, 'ns_4_5_0_r');
    const lane = outgoing.lane;
    outgoing.place(0, 'commuter', 7.9, 0);
    outgoing.place(1, 'commuter', 0.8, 0);
    const car = incoming.place(2, 'commuter', incoming.lane.lengthM - 26, 10);
    const wait = 20 * 120;
    for (let tick = 0; tick < wait + 8 * 120; tick++) {
      const distance = tick < wait ? 15 : 78;
      traffic.step(
        1 / 120,
        tick,
        tick / 120,
        rng,
        lane.startX + lane.dirX * distance,
        lane.startZ + lane.dirZ * distance,
        lane.dirX,
        lane.dirZ,
        0,
        false,
      );
      if (tick === wait - 1) {
        expect(car.edgeIndex).toBe(incoming.lane.edgeIndex);
        expect(car.s + car.lengthM / 2).toBeLessThan(incoming.lane.lengthM);
        expect(car.stuckTimerSec).toBe(0);
        expect(car.speedMs).toBeLessThan(0.1);
      }
    }
    expect(car.edgeIndex).toBe(lane.edgeIndex);
    expect(car.s).toBeGreaterThan(0);
  });

  it('never launches a waiting vehicle into the coasting window of an oncoming car', () => {
    const traffic = new TrafficManager(PHILLY_GRAPH, new SimEventBus(64));
    const rng = new SeededRng(1337);
    const { place, lane } = isolatedTraffic(traffic, PHILLY_GRAPH, 'ew_0_0_0_f');
    const npc = place(0, 'commuter', 15, 0.285);
    npc.stuckTimerSec = DEADLOCK_TIMEOUT_SEC - 0.004;
    const x = lane.startX + lane.dirX * 57,
      z = lane.startZ + lane.dirZ * 57;
    traffic.step(1 / 120, 1, 1 / 120, rng, x, z, -lane.dirX, -lane.dirZ, 15, false);
    expect(npc.accelerationLimit).toBe(0);
    expect(npc.speedMs).toBeLessThan(0.4);
    expect(traffic.getSummary().deadlockResolvedCount).toBe(0);
    for (let tick = 2; tick < 120; tick++)
      traffic.step(1 / 120, tick, tick / 120, rng, x, z, lane.dirX, lane.dirZ, 15, false);
    expect(npc.s).toBeGreaterThan(16);
    expect(traffic.getSummary().deadlockResolvedCount).toBe(0);
  });

  it('releases the braking cap and finishes returning to the lane beyond prediction range', () => {
    const traffic = new TrafficManager(PHILLY_GRAPH, new SimEventBus(64));
    const rng = new SeededRng(20261219);
    const { place, lane } = isolatedTraffic(traffic, PHILLY_GRAPH, 'ew_0_0_0_f');
    const npc = place(0, 'commuter', 15, 10);
    const step = (tick: number, distance: number) =>
      traffic.step(
        1 / 120,
        tick,
        tick / 120,
        rng,
        lane.startX + lane.dirX * distance,
        lane.startZ + lane.dirZ * distance,
        -lane.dirX,
        -lane.dirZ,
        20,
        false,
      );
    step(1, 50);
    expect(npc.accelerationLimit).toBeLessThan(0);
    expect(npc.contactSec).toBeLessThan(1.1);
    expect(npc.dodgeM).not.toBe(0);
    step(2, 200);
    expect(npc.accelerationLimit).toBe(Infinity);
    expect(npc.contactSec).toBe(Infinity);
    expect(npc.dodgeM).not.toBe(0);
    for (let i = 3; i <= 120; i++) step(i, 200);
    expect(npc.dodgeM).toBe(0);
    expect(npc.speedMs).toBeGreaterThan(10);
  });

  it('updates shared edge congestion weights on trouble spawn and resolves stalled deadlocks', () => {
    const bus = new SimEventBus(64);
    const traffic = new TrafficManager(MINI_CITY_GRAPH, bus);
    const rng = new SeededRng(999);
    traffic.reset(rng, 'midday', 0, 0);

    const trouble = traffic.triggerTrouble('construction', [], 'e_ns_2_2_n', 1, 0.1);
    expect(trouble).not.toBeNull();
    expect(traffic.edgeWeights[trouble!.edgeIndex]).toBeGreaterThanOrEqual(4.0);

    let stalledId: number | null = null;
    for (const edge of MINI_CITY_GRAPH.edges) {
      stalledId = traffic.forceNpcStallForTest(edge.index, DEADLOCK_TIMEOUT_SEC - 0.15);
      if (stalledId !== null) break;
    }
    expect(stalledId).not.toBeNull();

    for (let t = 0; t < 120; t += 1) {
      traffic.step(1 / 60, t, t / 60, rng, 0, 0, 0, -1, 0, false);
    }
    expect(traffic.getSummary().deadlockResolvedCount).toBeGreaterThanOrEqual(1);
  });
});
