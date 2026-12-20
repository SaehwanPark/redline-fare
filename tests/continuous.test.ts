import { describe, expect, it } from 'vitest';
import { CitySimulation } from '../src/core';
import { MINI_CITY_GRAPH, MINI_CITY_WORLD_LAYOUT } from '../src/data/mini-city';
import { PHILLY_GRAPH, PHILLY_CITY_PACK, PHILLY_WORLD_LAYOUT } from '../src/data/philly-city';
import { ContinuousRun, type Trip } from '../dev/headless/continuous';
import { drive, driveInTraffic, stageApproach } from '../dev/headless/route-driver';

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
