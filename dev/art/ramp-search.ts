import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { CitySimulation } from '../../src/core';
import { PHILLY_GRAPH, PHILLY_CITY_PACK, PHILLY_WORLD_LAYOUT } from '../../src/data/philly-city';
import { yawFromQuat } from '../../src/shared';

// Explain why the standard C2 shot needs an additional close-traffic
// control. This is a geometric search, not a count of visible NPCs.
const root = process.argv[2];
assert(root);
const name = join(root, 'merge-webgpu');
const data = gunzipSync(readFileSync(name + '.f64.gz'));
const tape = new Float64Array(data.buffer, data.byteOffset, data.length / 8);
const { state, build } = JSON.parse(readFileSync(name + '.trace.json', 'utf8'));
const view = state.scenario.view;
assert.equal(view.id, 'merge');
assert.equal(view.approach, 0);
assert.equal(tape.length, 1342 * 9);
assert.equal(createHash('sha256').update(data).digest('hex'), state.input);

async function nearest(seed: number, ramp: boolean) {
  const city = await CitySimulation.create({
    layout: PHILLY_WORLD_LAYOUT,
    roadGraph: PHILLY_GRAPH,
    cityPack: PHILLY_CITY_PACK,
    presetId: 'ff_compact',
    timeOfDay: 'midday',
    drivingMode: 'Comfort',
    autoCycleTime: true,
    autoTroubles: true,
    seed,
  });
  try {
    const anchor = city.roadGraph.anchorById.get(view.origin)!;
    city.setTimeOfDay(view.stage);
    city.setAutoCycleTime(false);
    city.sim.teleportToPose(anchor.pos.x, anchor.pos.z, Math.atan2(-anchor.dirX, -anchor.dirZ));
    if (ramp) city.traffic.reset(city.sim.rng, view.stage, anchor.pos.x, anchor.pos.z);
    const revision = city.sim.getPoseRevision();
    city.spawnCall({
      tier: 'standard_vip',
      pickupAnchorId: view.pickup,
      dropoffAnchorId: view.drop,
      autoAccept: true,
    });
    for (let i = 0; i < tape.length; i += 9) {
      const gear = tape[i + 8];
      assert(gear === 0 || gear === 1 || gear === -1);
      city.step(
        {
          throttle: tape[i]!,
          brake: tape[i + 1]!,
          steer: tape[i + 2]!,
          handbrake: tape[i + 3]!,
          mouseSteerNorm: tape[i + 4]!,
          freelookYaw: tape[i + 5]!,
          freelookPitch: tape[i + 6]!,
          isDigitalSteer: !!tape[i + 7],
          gearShiftRequest: gear,
        },
        1 / 120,
      );
    }
    const s = city.getVehicleSnapshot();
    assert.equal(s.tick, state.vehicle.tick);
    assert.equal(s.totalCollisions, 0);
    assert.equal(revision, city.sim.getPoseRevision());
    assert.deepEqual(s.position, state.vehicle.position);
    const t = city.syncNpcRenderBuffer(),
      p = s.position,
      y = yawFromQuat(s.rotation);
    if (!ramp && seed === 20261219) assert.equal(JSON.stringify(t), state.scenario.traffic);
    let near: { id: number; lateral: number; forward: number; metres: number } | null = null;
    for (let j = 0; j < t.count; j++) {
      const dx = t.posX[j]! - p.x,
        dz = t.posZ[j]! - p.z;
      const lateral = dx * Math.cos(y) - dz * Math.sin(y),
        forward = -dx * Math.sin(y) - dz * Math.cos(y);
      const metres = Math.hypot(lateral, forward);
      if (forward < 1 || Math.abs(lateral) > (forward + 6) * 0.85 || metres >= (near?.metres ?? 30))
        continue;
      near = { id: t.id[j]!, lateral, forward, metres };
    }
    return near;
  } finally {
    city.dispose();
  }
}

const rows = [];
for (let seed = 20261219; seed < 20261219 + 256; seed++) {
  rows.push({ seed, original: await nearest(seed, false), ramp: await nearest(seed, true) });
  if (rows.length % 32 === 0)
    console.log(
      rows.length,
      rows.filter((r) => r.original).length,
      rows.filter((r) => r.ramp).length,
    );
}
writeFileSync(join(root, 'ramp-search.json'), JSON.stringify({ build, input: state.input, rows }));
