import { describe, expect, it } from 'vitest';
import { PHILLY_GRAPH } from '../src/data/philly-city';
import { SimEventBus } from '../src/shared/events';
import { SeededRng } from '../src/shared/math';
import { NPC_ARCHETYPES, TrafficManager } from '../src/traffic';
import { screenedByBuilding, spawnClear } from '../src/traffic/spawn';

describe('Traffic placement', () => {
  it('needs a solid facade between the player and the entire distant spawn', () => {
    const block = {
      ...PHILLY_GRAPH.buildings[0]!,
      centerX: 0,
      centerZ: -50,
      halfWidthX: 30,
      halfLengthZ: 25,
      heightM: 16,
      yawRad: 0,
    };
    const test = (overrides: Partial<typeof block>, z = -120) =>
      screenedByBuilding([{ ...block, ...overrides }], 0, 0, 0, z);
    expect(test({})).toBe(true);
    expect(test({}, -85)).toBe(false);
    expect(test({ centerX: 12 })).toBe(false);
    expect(test({ centerZ: 25 })).toBe(false);
    expect(test({ centerZ: -160 })).toBe(false);
    expect(test({ heightM: 4 })).toBe(false);
    expect(test({ yawRad: 1 })).toBe(false);
  });

  it('keeps a following gap and leaves room for a crossing truck or wreck', () => {
    const other = {
      ...NPC_ARCHETYPES.heavy,
      active: true,
      worldX: 15,
      worldZ: 0,
      edgeIndex: 1,
      laneIndex: 0,
      s: 15,
    };
    const canPlace = (x: number, edge = 1) =>
      spawnClear([other], edge, 0, x, x, 0, NPC_ARCHETYPES.commuter);
    expect(canPlace(6)).toBe(false);
    expect(canPlace(4)).toBe(true);
    expect(canPlace(9, 2)).toBe(false);
    expect(canPlace(6, 2)).toBe(true);
    other.active = false;
    expect(canPlace(15)).toBe(true);
  });

  it('publishes a vacant slot before replacing a distant car on the following tick', () => {
    const traffic = new TrafficManager(PHILLY_GRAPH, new SimEventBus(64));
    const rng = new SeededRng(1);
    traffic.reset(rng, 'late_night', 2.4, 160);
    const car = traffic['npcs'][0]!;
    const generation = car.generation;
    car.worldZ = 580;
    car.unseenSec = 1;
    const step = (tick: number) =>
      traffic.step(1 / 120, tick, tick / 120, rng, 2.4, 160, 0, -1, 0, false);
    step(1);
    expect(traffic.getNpcPosition(car.id)).toBeNull();
    expect(car.retiredFor).toBe('distance');
    step(2);
    expect(car.active).toBe(true);
    expect(car.generation).toBe(generation + 1);
    expect(traffic.getSummary().activeNpcCount).toBe(14);
  });

  it('keeps all 44 initial cars separate even before the first lane update', () => {
    const traffic = new TrafficManager(PHILLY_GRAPH, new SimEventBus(64));
    traffic.reset(new SeededRng(1), 'evening_rush', 2.4, 160);
    const cars = traffic['npcs'].filter((n) => n.active);
    expect(cars).toHaveLength(44);
    let separation = Infinity;
    for (const a of cars)
      for (const b of cars) {
        if (a.id >= b.id) continue;
        const distance = Math.hypot(a.worldX - b.worldX, a.worldZ - b.worldZ);
        separation = Math.min(
          separation,
          distance - (Math.hypot(a.lengthM, a.widthM) + Math.hypot(b.lengthM, b.widthM)) / 2,
        );
      }
    expect(separation).toBeGreaterThan(0);
  });

  it('leaves a truck room to stop and signal past double-parked cars at a lane entrance', () => {
    const traffic = new TrafficManager(PHILLY_GRAPH, new SimEventBus(64));
    const truck = NPC_ARCHETYPES.heavy;
    let minimum = Infinity;
    for (let seed = 0; seed < 32; seed++) {
      traffic.reset(new SeededRng(seed), 'evening_rush', 2.4, 160);
      for (const npc of traffic['npcs']) {
        if (!npc.active || npc.archetype !== 'double_parked') continue;
        minimum = Math.min(minimum, npc.s - (npc.lengthM + truck.lengthM) / 2 - truck.minHeadwayM);
      }
    }
    expect(Number.isFinite(minimum)).toBe(true);
    expect(minimum).toBeGreaterThan(8);
  });

  it('includes distant footprints for a fallen post without enabling distant colliders', () => {
    const traffic = new TrafficManager(PHILLY_GRAPH, new SimEventBus(64));
    traffic.reset(new SeededRng(1), 'evening_rush', 2.4, 160);
    const distant = traffic.collectHybridProxies(2.4, 160, true).filter((p) => p.active);
    expect(distant).toHaveLength(44);
    expect(distant.every((p) => p.mode === 'math' && p.halfLengthM > 0)).toBe(true);
    expect(traffic.collectHybridProxies(2.4, 160).some((p) => p.active)).toBe(false);
  });
});
