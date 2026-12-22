import assert from 'node:assert/strict';
import { CitySimulation } from '../../src/core';
import { MINI_CITY_GRAPH, MINI_CITY_WORLD_LAYOUT } from '../../src/data/mini-city';
import type { DispatchStepInput } from '../../src/dispatch';
import { FIXED_DT, type VehicleId, type UpgradeLoadout } from '../../src/shared';
import { drive, stageApproach } from './route-driver';

// Isolate the VIP scoring rules from the handling test. Feed identical telemetry
// to the real dispatch controller after the car has picked up a passenger.
export async function measureComfort(presetId: VehicleId, upgrades: UpgradeLoadout, seed: number) {
  const city = await CitySimulation.create({
    presetId,
    upgrades,
    seed,
    drivingMode: 'Comfort',
    layout: MINI_CITY_WORLD_LAYOUT,
    roadGraph: MINI_CITY_GRAPH,
    autoTroubles: false,
    autoCycleTime: false,
  });
  try {
    const pickupAnchorId = 'anc_market_w';
    stageApproach(city, pickupAnchorId);
    assert(
      city.spawnCall({
        pickupAnchorId,
        dropoffAnchorId: 'anc_3rd_oldcity',
        tier: 'standard_vip',
        autoAccept: true,
      }),
    );
    const d = city.dispatch;
    for (let i = 0; i < 1200 && d.getPhase() !== 'to_dropoff'; i++) city.step(drive(city));
    assert.equal(d.getPhase(), 'to_dropoff');
    const v = city.getVehicleSnapshot();
    let tick = v.tick;
    const score = () => d.getSnapshot().satisfaction;
    const pulse = (
      ticks: number,
      longG: number,
      surface: 'cobblestone' | 'asphalt' = 'asphalt',
    ) => {
      const before = score();
      const sample: DispatchStepInput = {
        dt: FIXED_DT,
        tick,
        simTimeSec: tick * FIXED_DT,
        rng: city.sim.rng,
        carX: v.position.x,
        carY: v.position.y,
        carZ: v.position.z,
        velocity: { x: 0, y: 0, z: -12 },
        carYawRad: 0,
        carFwdX: 0,
        carFwdZ: -1,
        speedMs: 12,
        speedKmh: 43.2,
        slipAngleDeg: 0,
        longG,
        latG: 0,
        maxGripUtilization: 0,
        throttle: longG > 0 ? 1 : 0,
        brake: longG < 0 ? 1 : 0,
        handbrake: 0,
        drivingMode: 'Comfort',
        surface,
        currentEdgeIndex: city.navigation.getSnapshot().currentEdgeIndex,
        routeEstimator: () => null,
      };
      const callbacks = { onTargetAnchorChanged: () => assert.fail('Unexpected drop-off') };
      for (let i = 0; i < ticks; i++) {
        tick++;
        d.step({ ...sample, tick, simTimeSec: tick * FIXED_DT }, callbacks);
      }
      return before - score();
    };
    pulse(60, 0);
    const cobbles = pulse(240, 0, 'cobblestone');
    pulse(60, 0);
    const before = score();
    d.notifyPotholeHit(1);
    const pothole = before - score();
    const launch = pulse(210, 0.9);
    pulse(60, 0);
    const braking = pulse(210, -0.9);
    assert.equal(d.getPhase(), 'to_dropoff');
    return { presetId, upgrades, cobbles, pothole, launch, braking };
  } finally {
    city.dispose();
  }
}
