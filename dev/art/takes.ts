import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { CitySimulation } from '../../src/core';
import { PHILLY_CITY_PACK, PHILLY_GRAPH, PHILLY_WORLD_LAYOUT } from '../../src/data/philly-city';
import type { views } from '../browser/streets-observer';
import { issued } from '../browser/licensed';
import { drive } from '../headless/route-driver';
import type { Manifest } from './served';

export const takes = {
  merge: { from: 126, frames: 780 },
  'old-city': { from: 14, frames: 720 },
  S2: { from: 11904, frames: 720, source: 'S1' },
  S3: { from: 90996, frames: 720, source: 'grid/pines' },
  S4: { from: 57251, frames: 720, source: 'S3' },
  S6: { from: 25528, frames: 720, source: 'fixed/sites/south-bridge' },
} as const;
export type TakeId = keyof typeof takes;
type Street = (typeof views)[number];
type Reference = {
  manifest: Manifest;
  rows: Record<
    string,
    {
      trace: {
        state: {
          input: string;
          trajectory: string;
          vehicle: { tick: number };
          scenario: { seed?: number; view?: Street; track?: string; time?: string };
        };
      };
    }
  >;
};
export const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');
export const releases: Record<'before' | 'after', Reference> = JSON.parse(
  gunzipSync(readFileSync('docs/metrics/1.38.0-release-views.json.gz')).toString(),
);

// Continue the route driver through the turn and the entire pickup. Generate
// this tape once, then feed exactly those controls to both published games.
async function cityTape(view: Street, seed: number, length: number, prefix: Buffer) {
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
    const a = city.roadGraph.anchorById.get(view.origin ?? view.pickup);
    assert(a && view.approach !== null);
    city.setTimeOfDay(view.stage);
    city.setAutoCycleTime(false);
    city.sim.teleportToPose(
      a.pos.x - a.dirX * view.approach,
      a.pos.z - a.dirZ * view.approach,
      Math.atan2(-a.dirX, -a.dirZ),
    );
    const revision = city.sim.getPoseRevision();
    assert(
      city.spawnCall({
        tier: 'standard_vip',
        pickupAnchorId: view.pickup,
        dropoffAnchorId: view.drop,
        autoAccept: true,
      }),
    );
    const tape = new Float64Array(length * 9);
    assert.equal(prefix.length % 72, 0);
    tape.set(new Float64Array(prefix.buffer, prefix.byteOffset, prefix.length / 8));
    for (let i = 0; i < length; i++) {
      const j = i * 9;
      if (j * 8 < prefix.length) {
        const gearShiftRequest = tape[j + 8];
        assert(gearShiftRequest === 0 || gearShiftRequest === 1 || gearShiftRequest === -1);
        city.step({
          throttle: tape[j]!,
          brake: tape[j + 1]!,
          steer: tape[j + 2]!,
          handbrake: tape[j + 3]!,
          mouseSteerNorm: tape[j + 4]!,
          freelookYaw: tape[j + 5]!,
          freelookPitch: tape[j + 6]!,
          isDigitalSteer: !!tape[j + 7],
          gearShiftRequest,
        });
        continue;
      }
      const p = drive(city);
      tape.set(
        [
          p.throttle,
          p.brake,
          p.steer,
          p.handbrake,
          p.mouseSteerNorm,
          p.freelookYaw,
          p.freelookPitch,
          +p.isDigitalSteer,
          p.gearShiftRequest,
        ],
        i * 9,
      );
      city.step(p);
    }
    assert.equal(city.sim.getPoseRevision(), revision);
    assert.equal(city.getVehicleSnapshot().totalCollisions, 0);
    if (view.id === 'old-city') assert.equal(city.dispatch.getPhase(), 'to_dropoff');
    return Buffer.from(tape.buffer);
  } finally {
    city.dispose();
  }
}

export async function makeTake(dir: string, id: TakeId) {
  const key = id + '-webgpu';
  const spec = takes[id];
  const last = spec.from + 2 * (spec.frames - 1);
  const state = releases.after.rows[key]!.trace.state;
  const { view, seed } = state.scenario;
  const at = state.vehicle.tick;
  const index = (at - spec.from) / 2;
  assert(Number.isInteger(index) && index >= 0 && index < spec.frames);
  const data =
    'source' in spec
      ? gunzipSync(readFileSync(join(dir, spec.source + '-webgpu.f64.gz'))).subarray(0, last * 72)
      : await cityTape(view!, seed!, last, gunzipSync(readFileSync(join(dir, key + '.f64.gz'))));
  assert.equal(data.length, last * 72);
  const prefix = sha(data.subarray(0, at * 72));
  for (const build of [releases.before, releases.after]) {
    for (const backend of ['webgpu', 'webgl2']) {
      const ref = build.rows[id + '-' + backend]!.trace.state;
      assert.equal(ref.input, prefix, id + ' archived input');
      assert.equal(ref.vehicle.tick, at);
    }
  }
  return {
    id,
    from: spec.from,
    frames: spec.frames,
    last,
    at,
    index,
    scenario: state.scenario,
    data,
    hash: sha(data),
  };
}
