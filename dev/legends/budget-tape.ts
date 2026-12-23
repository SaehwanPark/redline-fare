import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CitySimulation } from '../../src/core';
import { PHILLY_GRAPH, PHILLY_CITY_PACK, PHILLY_WORLD_LAYOUT } from '../../src/data/philly-city';
import { issued } from '../browser/licensed';
import { drive as navigate } from '../headless/route-driver';
import { makeInput } from '../headless/scenarios';
import { legendPreset, type Legend } from '../../src/shared/circuit/legends';
import type { VehicleSnapshot, RawInputFrame } from '../../src/shared/types';
import type { TimeOfDay } from '../../src/shared/phase2-types';
import { drive, readTrack } from './run';
import { hash } from './inputs';

// Supply only pedals and steering to the production step. Keep a separate
// reference pose for every tick, including warm-up and the final RAF.
const stride = 11;
function pack(data: Float64Array, v: Readonly<VehicleSnapshot>, u: Readonly<RawInputFrame>) {
  const p = v.position,
    q = v.rotation;
  data.set(
    [u.throttle, u.brake, u.steer, u.mouseSteerNorm, p.x, p.y, p.z, q.x, q.y, q.z, q.w],
    (v.tick - 1) * stride,
  );
}
function tape(
  data: Float64Array,
  seed: number,
  warmup: number,
  settlement: number,
  seconds: number,
) {
  const sample = data.subarray(0, (warmup + 120 * (seconds + 5)) * stride);
  return {
    seed,
    warmup,
    settlement,
    seconds,
    digest: hash(sample),
    data: Buffer.from(sample.buffer, sample.byteOffset, sample.byteLength).toString('base64'),
  };
}

export async function cityTape(stage: TimeOfDay) {
  const seed = 20261219;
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
  // Compare the first 180 s in every case and keep all city tapes through
  // the first settlement, also at night (tick 22673, after 180 s).
  const warmup = 8 * 120,
    seconds = 210;
  const ticks = warmup + (seconds + 5) * 120;
  try {
    city.spawnCall({ tier: 'standard_vip', autoAccept: false });
    city.setTimeOfDay(stage);
    city.setAutoCycleTime(false);
    const v = city.getVehicleSnapshot(),
      idle = makeInput(),
      data = new Float64Array(stride * ticks);
    let settlement = 0;
    while (v.tick < ticks) {
      const phase = city.dispatch.getPhase();
      if (v.tick >= warmup) {
        if (phase === 'offered') city.acceptOffer();
        if (phase === 'settled' && !settlement) settlement = v.tick;
        if (phase === 'settled' || phase === 'idle') city.spawnCall({ autoAccept: true });
      }
      const input = v.tick < warmup ? idle : navigate(city);
      city.step(input);
      pack(data, v, input);
    }
    assert.equal(city.sim.getPoseRevision(), 0);
    assert(settlement > warmup && settlement < warmup + seconds * 120);
    if (stage === 'evening_rush') assert.equal(settlement, 24638);
    return tape(data, seed, warmup, settlement, seconds);
  } finally {
    city.dispose();
  }
}

export async function trackTape(root: string, car: Legend) {
  // Keep the packaged AI completely unchanged. A separate pace for the
  // player prevents both cars overlapping for most of the measurement.
  const seed = 731;
  const pace =
    JSON.parse(readFileSync(join(root, 'limits', car + '-north-14729.json'), 'utf8')).pace - 0.005;
  const trial = {
    spec: legendPreset(car),
    track: readTrack('north'),
    seed,
    device: 'analog',
    laps: 1,
    pace,
  } as const;
  const { tape: controls, report: baseline } = await drive(trial);
  assert(baseline.valid === 1 && !baseline.collisions && !baseline.revisions && !baseline.fault);
  const data = new Float64Array(baseline.ticks * stride);
  let warmup = 0;
  const { report } = await drive(
    {
      ...trial,
      inspect(v, s) {
        if (!warmup && s < 20) warmup = v.tick + 3 * 120;
        const j = (v.tick - 1) * 4;
        pack(data, v, makeInput(controls[j], controls[j + 1], controls[j + 2], 0, false));
      },
    },
    controls,
  );
  assert.deepEqual(report, baseline);
  assert(warmup > 360);
  return tape(data, seed, warmup, 0, 180);
}
export type BudgetTape = Awaited<ReturnType<typeof cityTape>>;
