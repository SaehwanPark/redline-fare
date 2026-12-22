import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { CitySimulation } from '../../src/core';
import { PHILLY_GRAPH, PHILLY_CITY_PACK, PHILLY_WORLD_LAYOUT } from '../../src/data/philly-city';
import { issued } from '../browser/licensed';
import { drive, stageApproach } from './route-driver';
import { makeInput } from './scenarios';
import { sourceRevision } from './revision';

// Replay the entire old control tape, including the approach and any key
// held during pickup. Also measure where the same feedback driver arrives.
const [metrics, out] = process.argv.slice(2);
assert(metrics && out, 'Pass a metrics folder and a result path');
const packed = (name: string) =>
  JSON.parse(gunzipSync(readFileSync(join(metrics, name + '.json.gz'))).toString('utf8'));
const controls = packed('1.33.0-art-controls');
const original = packed('1.32.0-art');
const baseline = process.argv.includes('--baseline');
const hash = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const rows = [];
for (const scene of ['merge', 'parkway']) {
  const k = scene + '-webgpu';
  const state = original.files[k].trace.state;
  const { view, seed } = state.scenario;
  const bytes = gunzipSync(Buffer.from(controls.launch[k], 'base64'));
  assert.equal(hash(bytes), state.input);
  const tape = new Float64Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 8);
  assert.equal(tape.length, state.vehicle.tick * 9);
  assert.equal(view.approach, 22);
  for (const mode of ['fixed', 'onRelease', 'driver']) {
    const city = await CitySimulation.create({
      layout: PHILLY_WORLD_LAYOUT,
      roadGraph: PHILLY_GRAPH,
      cityPack: PHILLY_CITY_PACK,
      seed,
      presetId: 'ff_compact',
      drivingMode: 'Comfort',
      timeOfDay: 'midday',
      autoCycleTime: true,
      autoTroubles: true,
      startingProgression: issued,
    });
    try {
      city.setTimeOfDay(view.stage);
      city.setAutoCycleTime(false);
      stageApproach(city, view.pickup);
      const pose = city.sim.getPoseRevision();
      assert(
        city.spawnCall({
          tier: 'standard_vip',
          autoAccept: true,
          pickupAnchorId: view.pickup,
          dropoffAnchorId: view.drop,
        }),
      );
      const v = city.getVehicleSnapshot(),
        samples: number[] = [],
        inputs: number[] = [];
      let entry = 0,
        release = 0,
        peak = 0;
      const contacts: { tick: number; kind: string; impulse: number }[] = [];
      city.sim.eventBus.subscribe((e) => {
        if (e.type === 'collision')
          contacts.push({ tick: e.tick, kind: e.targetKind, impulse: e.impulseNs });
      });
      let extra = 0;
      for (let i = 0; i < tape.length; i += 9) {
        // The next sample after the original 72-tick pickup starts steering.
        // Hold the preceding pedal only until the curb animation lets go.
        if (mode === 'onRelease' && entry && !release && i === 9 * (entry + 72)) {
          i -= 9;
          assert(++extra <= 168);
          assert.deepEqual([...tape.slice(i, i + 9)], [1, 0, 0, 0, 0, 0, 0, 0, 0]);
        }
        const u =
          mode === 'driver'
            ? drive(city)
            : makeInput(tape[i], tape[i + 1], tape[i + 2], tape[i + 3], !!tape[i + 7]);
        inputs.push(
          u.throttle,
          u.brake,
          u.steer,
          u.handbrake,
          u.mouseSteerNorm,
          u.freelookYaw,
          u.freelookPitch,
          +u.isDigitalSteer,
          u.gearShiftRequest,
        );
        city.step(u);
        const p = v.position,
          q = v.rotation;
        samples.push(
          v.tick,
          p.x,
          p.y,
          p.z,
          q.x,
          q.y,
          q.z,
          q.w,
          v.speedMs,
          v.yawRateRadS,
          v.totalCollisions,
          v.lastImpulseNs,
        );
        for (const w of v.wheels)
          samples.push(+w.grounded, w.normalLoadN, w.slipRatio, w.slipAngleRad, w.suspensionLength);
        if (city.dispatch.isAutoStopping()) {
          if (!entry) entry = v.tick;
          peak = Math.max(peak, v.speedKmh);
        }
        if (!release && city.dispatch.getPhase() === 'to_dropoff') release = v.tick;
      }
      const input = hash(new Uint8Array(new Float64Array(inputs).buffer));
      const trajectory = hash(new Uint8Array(new Float64Array(samples).buffer));
      assert(entry && release > entry && release - entry <= 240);
      assert.equal(pose, city.sim.getPoseRevision());
      assert.equal(v.tick, state.vehicle.tick + extra);
      if (mode === 'fixed' || (mode === 'onRelease' && baseline)) assert.equal(input, state.input);
      if (baseline || mode !== 'fixed') assert.equal(v.totalCollisions, 0);
      if (baseline) assert.deepEqual(v.position, state.vehicle.position);
      const p = v.position,
        q = state.vehicle.position;
      const row = {
        scene,
        mode,
        input,
        trajectory,
        entry,
        release,
        peak,
        tick: v.tick,
        x: p.x,
        z: p.z,
        gap: Math.hypot(p.x - q.x, p.z - q.z),
        hits: v.totalCollisions,
      };
      if (mode === 'onRelease') assert(row.gap < 0.002);
      rows.push({ ...row, extra, contacts });
      console.log(scene, mode, entry, release, peak, row.gap);
    } finally {
      city.dispose();
    }
  }
}
writeFileSync(out, JSON.stringify({ commit: sourceRevision(), rows }));
