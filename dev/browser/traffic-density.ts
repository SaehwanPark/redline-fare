import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Quaternion, Vector3 } from 'three';
import { CitySimulation } from '../../src/core';
import { PHILLY_CITY_PACK, PHILLY_GRAPH, PHILLY_WORLD_LAYOUT } from '../../src/data/philly-city';
import { ChaseCameraRig } from '../../src/renderer/camera-rig';
import {
  TIME_STAGE_ORDER,
  VEHICLE_PRESET_ORDER,
  type TimeOfDay,
  type VehicleId,
} from '../../src/shared';
import { MAX_NPC_SLOTS } from '../../src/shared/phase2-types';
import { TIME_OF_DAY_PROFILES } from '../../src/traffic/archetypes';
import { behindBuilding } from '../blocked-car';
import { sourceRevision } from '../headless/revision';
import { makePilot } from '../headless/route-driver';

// Fixed lighting and density for each five-minute run. Sample car centres
// at 4 Hz through a 60 Hz chase camera. These are projections, not pixels.
async function sample(timeOfDay: TimeOfDay, seed: number, presetId: VehicleId) {
  const city = await CitySimulation.create({
    layout: PHILLY_WORLD_LAYOUT,
    roadGraph: PHILLY_GRAPH,
    cityPack: PHILLY_CITY_PACK,
    presetId,
    seed,
    drivingMode: 'Comfort',
    timeOfDay,
    autoTroubles: true,
    autoCycleTime: false,
  });
  const drive = makePilot([]);
  const rig = new ChaseCameraRig(16 / 9);
  const point = new Vector3(),
    position = new Vector3(),
    rotation = new Quaternion();
  const v = city.getVehicleSnapshot();
  const target = TIME_OF_DAY_PROFILES[timeOfDay].targetNpcCount;
  const counts = {
    samples: 0,
    active: 0,
    within350: 0,
    within100: 0,
    projected350: 0,
    projected100: 0,
    unobstructed350: 0,
    unobstructed100: 0,
    empty: 0,
    longestEmpty: 0,
  };
  let gap = 0,
    meters = 0;
  try {
    rig.resetToSnapshot(v);
    for (let tick = 1; tick <= 120 * 300; tick++) {
      const phase = city.dispatch.getPhase();
      if (phase === 'settled' || phase === 'idle') city.spawnCall({ autoAccept: true });
      if (phase === 'offered') city.acceptOffer();
      city.step(drive(city));
      meters += v.speedMs / 120;
      if (tick % 2) continue;
      rig.update(v, position.copy(v.position), rotation.copy(v.rotation), 1 / 60);
      rig.camera.updateMatrixWorld();
      if (tick % 30) continue;
      counts.samples++;
      const before = counts.projected350;
      let active = 0;
      for (const n of city.traffic['npcs']) {
        if (!n.active) continue;
        active++;
        const distance = Math.hypot(n.worldX - v.position.x, n.worldZ - v.position.z);
        if (distance > 350) continue;
        counts.within350++;
        if (distance <= 100) counts.within100++;
        point.set(n.worldX, n.worldY, n.worldZ).project(rig.camera);
        if (Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) > 1) continue;
        counts.projected350++;
        if (distance <= 100) counts.projected100++;
        if (behindBuilding(rig.camera.position, n.worldX, n.worldZ, 0)) continue;
        counts.unobstructed350++;
        if (distance <= 100) counts.unobstructed100++;
      }
      assert(active <= MAX_NPC_SLOTS);
      counts.active += active;
      gap = counts.projected350 === before ? gap + 1 : 0;
      if (gap) counts.empty++;
      counts.longestEmpty = Math.max(gap, counts.longestEmpty);
    }
    assert.equal(counts.samples, 1200);
    assert.equal(city.sim.getPoseRevision(), 0);
    return { timeOfDay, seed, presetId, target, meters, collisions: v.totalCollisions, ...counts };
  } finally {
    city.dispose();
  }
}

const rows: Awaited<ReturnType<typeof sample>>[] = [];
for (const time of TIME_STAGE_ORDER) {
  for (const seed of [1, 20261219, 0, 1337, 4294967295, 99999]) {
    for (const preset of VEHICLE_PRESET_ORDER) rows.push(await sample(time, seed, preset));
    console.log(time, seed, rows.length, 'runs');
  }
}
const samples = rows.reduce((sum, r) => sum + r.samples, 0);
const mean = (key: 'within100' | 'projected350' | 'empty') =>
  rows.reduce((sum, r) => sum + r[key], 0) / samples;
console.log({
  samples,
  near: mean('within100'),
  projected: mean('projected350'),
  emptyPct: 100 * mean('empty'),
});
mkdirSync('artifacts', { recursive: true });
writeFileSync(
  'artifacts/traffic-density.json',
  JSON.stringify({ revision: sourceRevision(), sampleHz: 4, rows }, null, 2),
);
