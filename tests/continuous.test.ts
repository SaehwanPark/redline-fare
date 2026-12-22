import { describe, expect, it } from 'vitest';
import { CitySimulation } from '../src/core';
import { MINI_CITY_GRAPH, MINI_CITY_WORLD_LAYOUT } from '../src/data/mini-city';
import { PHILLY_GRAPH, PHILLY_CITY_PACK, PHILLY_WORLD_LAYOUT } from '../src/data/philly-city';
import { ContinuousRun, type Trip } from '../dev/headless/continuous';
import { drive, driveInTraffic, makePilot, stageApproach } from '../dev/headless/route-driver';
import { isolatedTraffic } from '../dev/headless/traffic-fixture';
import { makeInput } from '../dev/headless/scenarios';

const trip: Trip = {
  tier: 'standard_vip',
  pickupAnchorId: 'anc_market_w',
  dropoffAnchorId: 'anc_3rd_oldcity',
};
async function create() {
  const city = await CitySimulation.create({
    layout: MINI_CITY_WORLD_LAYOUT,
    roadGraph: MINI_CITY_GRAPH,
    seed: 1337,
    presetId: 'ff_compact',
  });
  return { city, run: new ContinuousRun(city, trip.pickupAnchorId) };
}
describe('continuous rides', () => {
  it('preserves the seeded first offer when initial traffic needs extra placement attempts', async () => {
    const city = await CitySimulation.create({
      layout: PHILLY_WORLD_LAYOUT,
      roadGraph: PHILLY_GRAPH,
      cityPack: PHILLY_CITY_PACK,
      seed: 20261219,
      presetId: 'ff_compact',
      timeOfDay: 'midday',
    });
    try {
      const first = () => city.spawnCall({ tier: 'standard_vip' });
      const offer = first();
      expect(offer).toMatchObject({
        pickupAnchorId: 'anc_cc_city_hall_n',
        dropoffAnchorId: 'anc_hw_vine_e',
      });
      city.reset(20261219);
      expect(first()).toEqual(offer);
    } finally {
      city.dispose();
    }
  });

  it('keeps the 5th Street destination through a spin on the final turn', async () => {
    const city = await CitySimulation.create({
      layout: PHILLY_WORLD_LAYOUT,
      roadGraph: PHILLY_GRAPH,
      cityPack: PHILLY_CITY_PACK,
      seed: 20261219,
      presetId: 'awd_rally',
      drivingMode: 'Comfort',
      autoCycleTime: false,
      timeOfDay: 'morning_rush',
      autoTroubles: true,
    });
    const pickupAnchorId = 'anc_cc_market_w';
    const run = new ContinuousRun(city, pickupAnchorId, (c) => {
      const input = driveInTraffic(c);
      if (c.dispatch.getPhase() !== 'to_dropoff') return input;
      return {
        ...input,
        throttle: Math.min(input.throttle, 0.52),
        brake: Math.min(input.brake, 0.44),
      };
    });
    try {
      const result = run.ride({
        pickupAnchorId,
        dropoffAnchorId: 'anc_oc_5th_cobble',
        tier: 'standard_vip',
      });
      expect(result.failure).toBeNull();
      expect(result.report?.arrivedInTime).toBe(true);
    } finally {
      run.dispose();
    }
  });

  it('yields to cross traffic on the RR route from Girard Parkway to the ramp', async () => {
    const city = await CitySimulation.create({
      layout: PHILLY_WORLD_LAYOUT,
      roadGraph: PHILLY_GRAPH,
      cityPack: PHILLY_CITY_PACK,
      seed: 23953106,
      presetId: 'rr_targa',
      drivingMode: 'Comfort',
      autoCycleTime: false,
      timeOfDay: 'midday',
      autoTroubles: true,
    });
    const pickupAnchorId = 'anc_pk_girard_e';
    const run = new ContinuousRun(city, pickupAnchorId, driveInTraffic);
    try {
      const result = run.ride({
        pickupAnchorId,
        dropoffAnchorId: 'anc_hw_market_ramp',
        tier: 'standard_vip',
      });
      expect(result.failure).toBeNull();
      expect(result.report?.arrivedInTime).toBe(true);
    } finally {
      run.dispose();
    }
  });

  it('waits for the rear of a turning bus before setting off from the crossing', async () => {
    const city = await CitySimulation.create({
      layout: PHILLY_WORLD_LAYOUT,
      roadGraph: PHILLY_GRAPH,
      cityPack: PHILLY_CITY_PACK,
      autoCycleTime: false,
      autoTroubles: true,
      timeOfDay: 'midday',
      seed: 23457853,
      presetId: 'fr_grand',
      drivingMode: 'Drift',
      upgrades: { suspension: 1, turbo: 1, tires: 1, brakes: 1 },
    });
    const pickupAnchorId = 'anc_oc_15th_trolley_n';
    const reversals: number[] = [];
    const run = new ContinuousRun(city, pickupAnchorId, makePilot(reversals));
    try {
      const result = run.ride({
        pickupAnchorId,
        dropoffAnchorId: 'anc_cc_chinatown',
        tier: 'thrill',
      });
      expect(result.failure).toBeNull();
      expect(result.report?.collisionsDuringRide).toBe(0);
      expect(reversals).toHaveLength(0);
    } finally {
      run.dispose();
    }
  });

  it.each([
    { kind: 'heavy', presetId: 'awd_rally', lead: 8.4, speed: 11.7, laneIndex: 1 },
    { kind: 'commuter', presetId: 'fr_coupe', lead: 13, speed: 4.5, laneIndex: 0 },
  ] as const)(
    'keeps a gap behind a turning $kind',
    async ({ kind, presetId, lead, speed, laneIndex }) => {
      const city = await CitySimulation.create({
        layout: PHILLY_WORLD_LAYOUT,
        roadGraph: PHILLY_GRAPH,
        cityPack: PHILLY_CITY_PACK,
        autoCycleTime: false,
        timeOfDay: 'midday',
        seed: 0,
        presetId,
        drivingMode: 'Comfort',
      });
      try {
        const v = city.getVehicleSnapshot();
        city.sim.teleportToPose(220.7, -135, 0);
        const { lane, place } = isolatedTraffic(city.traffic, PHILLY_GRAPH, 'ns_5_3_0_r');
        const launch = makeInput(0.85, 0, 0, 0, false);
        for (let i = 0; i < 600 && v.speedMs < 11.8; i++) city.step(launch);
        expect(v.speedMs).toBeGreaterThanOrEqual(11.8);
        const car = place(42, kind, lane.startZ - v.position.z + lead, speed, laneIndex);
        car.plannedExit = PHILLY_GRAPH.edgeById.get('ew_5_3_0_f')!.index;
        expect(
          city.spawnCall({
            pickupAnchorId: 'anc_cc_broad_far_n',
            dropoffAnchorId: 'anc_oc_3rd_south',
            autoAccept: true,
          }),
        ).not.toBeNull();
        let closest = Infinity;
        for (let tick = 0; tick < 1200; tick++) {
          city.step(driveInTraffic(city));
          closest = Math.min(
            closest,
            Math.hypot(v.position.x - car.worldX, v.position.z - car.worldZ),
          );
        }
        expect(closest).toBeGreaterThan(7);
        expect(v.totalCollisions).toBe(0);
        expect(v.position.z).toBeLessThan(-230);
        expect(car.worldX).toBeGreaterThan(230);
      } finally {
        city.dispose();
      }
    },
  );

  it('detects an extra passenger charge even when the payout balances', async () => {
    const { city, run } = await create();
    const off = city.sim.eventBus.subscribe((event) => {
      if (event.type === 'call_update' && event.phase === 'to_dropoff') {
        // Simulate a second dispatch notification without a physical impact.
        city.dispatch.notifyCollision(1000, event.tick, event.simTimeSec);
      }
    });
    try {
      const result = run.ride(trip);
      expect(result.report?.totalPayout).toBeGreaterThan(0);
      expect(result.failure?.reason).toBe('collision count mismatch');
    } finally {
      off();
      run.dispose();
    }
  });

  it('rejects a mid-trip teleport even when dispatch subsequently pays out', async () => {
    const { city, run } = await create();
    try {
      const unsubscribe = city.sim.eventBus.subscribe((event) => {
        if (event.type === 'call_update' && event.phase === 'to_dropoff')
          stageApproach(city, trip.dropoffAnchorId);
      });
      const result = run.ride(trip);
      unsubscribe();
      expect(result.failure?.reason).toBe('teleport');
      for (let i = 0; i < 1600 && city.dispatch.getPhase() !== 'settled'; i++)
        city.step(drive(city));
      expect(city.getProgression().completedCalls).toBe(1);
      expect(result.passed).toBe(false);
      expect(run.ride(trip).passed).toBe(false);
    } finally {
      run.dispose();
    }
  });
  it.each(['departing', 'ahead', 'blocked'])(
    'keeps a safe curb pose with a slow car at the stop (%s)',
    async (traffic) => {
      const city = await CitySimulation.create({
        layout: PHILLY_WORLD_LAYOUT,
        roadGraph: PHILLY_GRAPH,
        cityPack: PHILLY_CITY_PACK,
        seed: 20261219,
        presetId: 'ff_compact',
      });
      try {
        const a = PHILLY_GRAPH.anchorById.get('anc_oc_3rd_south')!;
        const { place, lane } = isolatedTraffic(city.traffic, PHILLY_GRAPH, a.edgeId);
        const npc = place(
          13,
          'lane_changer',
          lane.lengthM * a.tAlongEdge + (traffic === 'ahead' ? 8 : 0),
          1.5,
        );
        city.sim.teleportToPose(a.pos.x, a.pos.z + 4.7, a.yawRad);
        expect(
          city.spawnCall({
            pickupAnchorId: a.id,
            dropoffAnchorId: 'anc_hw_vine_c',
            autoAccept: true,
          }),
        ).not.toBeNull();
        const v = city.getVehicleSnapshot();
        const clearance = city.sim.getPreset().halfLengthM + npc.lengthM / 2;
        let gap = Infinity;
        let peak = 0;
        let released = 0;
        for (let tick = 1; tick <= (released ? released + 48 : 240); tick++) {
          npc.forcedStallForTest = traffic === 'blocked' && tick < 144;
          city.step(makeInput(1));
          gap = Math.min(gap, v.position.z - npc.worldZ - clearance);
          peak = Math.max(peak, v.position.y);
          if (!released) {
            expect(v.speedKmh).toBeLessThan(14);
            if (city.dispatch.getPhase() === 'to_dropoff') {
              released = tick;
              expect(v.speedKmh).toBeLessThan(0.05);
              if (traffic !== 'blocked') expect(v.position.z).toBeCloseTo(a.pos.z, 4);
              else expect(v.position.z).toBeGreaterThan(a.pos.z + 4);
            }
          }
        }
        expect(released).toBeGreaterThan(72);
        expect(released).toBeLessThan(240);
        expect(gap).toBeGreaterThan(0);
        expect(peak).toBeLessThan(1.2);
        expect(city.dispatch.getPhase()).toBe('to_dropoff');
        expect(v.totalCollisions).toBe(0);
        expect(v.speedMs).toBeGreaterThan(0.5);
      } finally {
        city.dispose();
      }
    },
  );

  it('prevents a second call during auto-stop and clears hazards when resetting', async () => {
    const { city, run } = await create();
    try {
      expect(city.spawnCall({ ...trip, autoAccept: true })).not.toBeNull();
      for (let i = 0; i < 1200 && !city.dispatch.isAutoStopping(); i++) city.step(drive(city));
      expect(city.dispatch.isHazardLightsOn()).toBe(true);
      expect(city.spawnCall({ ...trip, autoAccept: true })).toBeNull();
      expect(city.dispatch.getPhase()).toBe('pickup_stop');
      city.reset();
      expect(city.dispatch.isHazardLightsOn()).toBe(false);
      expect(city.dispatch.getPhase()).toBe('idle');
      expect(city.getProgression().completedCalls).toBe(0);
    } finally {
      run.dispose();
    }
  });

  it('fails closed on resets and deadlines', async () => {
    const { city, run } = await create();
    try {
      city.reset();
      expect(run.ride(trip).failure?.reason).toBe('reset');
    } finally {
      run.dispose();
    }
    const another = await create();
    try {
      expect(another.run.ride(trip, 2).failure).toEqual({ tick: 2, reason: 'timeout' });
    } finally {
      another.run.dispose();
    }
  });
});
