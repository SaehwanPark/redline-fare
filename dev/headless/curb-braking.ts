import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { CitySimulation } from '../../src/core';
import {
  PHILLY_GRAPH as graph,
  PHILLY_CITY_PACK,
  PHILLY_WORLD_LAYOUT,
} from '../../src/data/philly-city';
import { FIXED_DT, VEHICLE_PRESET_ORDER, type CurbAnchor, type VehicleId } from '../../src/shared';
import { isolatedTraffic } from './traffic-fixture';
import { sourceRevision } from './revision';
import { makeInput } from './scenarios';

// Isolate the automatic handover from approach technique and other traffic.
// The separate ZIP run starts 18 m back with ordinary keyboard input and traffic.
const seed = 20261219;
const city = await CitySimulation.create({
  layout: PHILLY_WORLD_LAYOUT,
  roadGraph: graph,
  cityPack: PHILLY_CITY_PACK,
  seed,
  freeVehicleMode: true,
  autoCycleTime: false,
  autoTroubles: false,
});
const coast = makeInput();
const gas = makeInput(1);

function run(preset: VehicleId, a: CurbAnchor, kmh: number, hold: boolean) {
  city.reset(seed, preset);
  isolatedTraffic(city.traffic, graph, a.edgeId);
  const offset = a.lengthM * 0.52 - 0.01;
  const x = a.pos.x - offset * a.dirX,
    z = a.pos.z - offset * a.dirZ;
  city.sim.teleportToPose(x, z, a.yawRad);
  const rig = city.sim['rig'];
  const vx = (a.dirX * kmh) / 3.6,
    vz = (a.dirZ * kmh) / 3.6;
  rig['chassisBody'].setLinvel({ x: vx, y: 0, z: vz }, true);
  rig.snapshot.linearVelocity.x = vx;
  rig.snapshot.linearVelocity.z = vz;
  assert(city.spawnCall({ pickupAnchorId: a.id, autoAccept: true, tier: 'standard_vip' }));
  const pose = city.sim.getPoseRevision();
  city.step(coast);
  const v = city.getVehicleSnapshot(),
    radius = city.sim.getPreset().wheelRadiusM;
  assert.equal(v.presetId, preset);
  assert.equal(city.dispatch.getPhase(), 'pickup_stop', a.id);
  const spin = v.wheels.map((w) => w.spinAngleRad);
  let lastX = v.position.x,
    lastZ = v.position.z;
  const entry = v.speedKmh,
    distance = Math.hypot(a.pos.x - lastX, a.pos.z - lastZ);
  let peak = 0,
    first = 0,
    rest = 0,
    rolled = 0,
    back = 0,
    error = 0,
    travelled = 0,
    speedError = 0,
    brakeTicks = 0,
    hazards = 0,
    ticks = 0;
  while (city.dispatch.isAutoStopping()) {
    city.step(hold ? gas : coast);
    const dx = v.position.x - lastX,
      dz = v.position.z - lastZ;
    const ds = dx * a.dirX + dz * a.dirZ;
    const speed = (Math.hypot(dx, dz) * 3.6) / FIXED_DT;
    if (ticks === 0) first = speed;
    speedError = Math.max(speedError, Math.abs(speed - v.speedKmh));
    if (v.brakingLightsOn) brakeTicks++;
    if (v.hazardLightsOn) hazards++;
    if (speed > 0.1) rest = ticks + 1;
    peak = Math.max(peak, speed);
    back = Math.max(back, -ds);
    travelled += ds;
    for (const w of v.wheels) {
      const metres = radius * (w.spinAngleRad - spin[w.index]!);
      error = Math.max(error, Math.abs(ds - metres));
      rolled += metres / 4;
      spin[w.index] = w.spinAngleRad;
    }
    lastX = v.position.x;
    lastZ = v.position.z;
    assert(++ticks <= 242);
  }
  const gap = Math.hypot(a.pos.x - lastX, a.pos.z - lastZ);
  assert.equal(city.dispatch.getPhase(), 'to_dropoff');
  assert.equal(city.sim.getPoseRevision(), pose);
  const rpmError = Math.abs(v.engineRpm - city.sim.getPreset().drivetrain.idleRpm);
  const height = v.position.y;
  city.step(coast);
  const lift = Math.abs(height - v.position.y);
  const release = Math.max(
    ...v.wheels.map((w) => Math.abs(w.spinAngleRad - spin[w.index]!) * radius),
  );
  return {
    preset,
    anchor: a.id,
    kmh,
    hold,
    entry,
    distance,
    first,
    peak,
    back,
    rest,
    ticks,
    rolled,
    travelled,
    speedError,
    brakeTicks,
    hazards,
    rpmError,
    lift,
    error,
    gap,
    release,
    hits: v.totalCollisions,
  };
}

const rows = [];
try {
  for (const preset of VEHICLE_PRESET_ORDER) {
    for (const a of graph.curbAnchors)
      for (const kmh of [0, 12, 24, 30])
        for (const hold of [false, true]) rows.push(run(preset, a, kmh, hold));
  }
} finally {
  city.dispose();
}
mkdirSync('artifacts', { recursive: true });
writeFileSync(
  'artifacts/curb-braking.json',
  JSON.stringify({ seed, commit: sourceRevision(), rows }),
);
for (const kmh of [0, 12, 24, 30]) {
  const cases = rows.filter((r) => r.kmh === kmh);
  console.log(
    kmh,
    cases.length,
    ...(['entry', 'first', 'peak', 'gap', 'back', 'error', 'release', 'hits'] as const).map(
      (key) => key + ' ' + Math.max(...cases.map((r) => r[key])).toFixed(5),
    ),
  );
}

if (!process.argv.includes('--baseline')) {
  assert.equal(rows.length, 2816);
  for (const row of rows) {
    assert(
      row.kmh === 0
        ? row.peak < 15
        : row.peak - row.entry < 0.04 && Math.abs(row.first - row.entry) < 0.04,
    );
    assert(row.ticks > row.rest && row.rest > 0);
    assert(row.hold ? row.ticks < 240 : row.ticks === 240);
    assert(row.speedError < 0.000001);
    assert(row.back < 0.0001 && row.gap < 0.0001 && row.hits === 0);
    assert(row.error < 0.00001 && Math.abs(row.rolled - row.travelled) < 0.00001);
    assert(row.brakeTicks === row.ticks && row.hazards === row.ticks);
    assert(row.release < 0.00001 && row.rpmError < 10 && row.lift < 0.001);
  }
}
