import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core/simulation';
import { CENTER_SEED } from '../../src/data/skills-course';
import { WHITEBOX_TEST_TRACK } from '../../src/data/whitebox-track';
import { keyThrottle } from '../../src/input/key-throttle';
import { DRIVING_MODE_ORDER, VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import { SURFACE_TAGS } from '../../src/shared/surfaces';
import { makeInput, detectSnapshotAnomalies } from './scenarios';
import { sourceRevision } from './revision';

function exercise(sim: HeadlessSimulation, digital: boolean, dir: number) {
  sim.reset(CENTER_SEED);
  const v = sim.getSnapshot();
  const counts = { quiet: 0, scrub: 0, spin: 0, slide: 0, lock: 0 };
  let peakDrive = 0,
    peakBrake = 0,
    front = 0,
    rear = 0,
    peakBody = 0,
    peakYaw = 0;
  let held = 0;
  function step(gas: boolean, brake = 0, steer = 0, handbrake = 0) {
    held = gas ? held + 1 : 0;
    sim.step(
      makeInput(gas ? (digital ? keyThrottle(held) : 1) : 0, brake, steer, handbrake, digital),
    );
    assert.equal(detectSnapshotAnomalies(v).length, 0);
    if (v.speedKmh > 65) return;
    counts[v.tireCue]++;
    for (const wheel of v.wheels) {
      if (!wheel.grounded) continue;
      peakDrive = Math.max(peakDrive, wheel.slipRatio);
      peakBrake = Math.max(peakBrake, -wheel.slipRatio);
      if (wheel.index < 2) front = Math.max(front, Math.abs(wheel.slipAngleRad));
      else rear = Math.max(rear, Math.abs(wheel.slipAngleRad));
    }
    peakBody = Math.max(peakBody, Math.abs(v.slipAngleDeg));
    peakYaw = Math.max(peakYaw, Math.abs(v.yawRateRadS));
  }
  for (let i = 0; i < 120; i++) step(false);
  while (v.speedKmh < 50 && v.tick < 2400) step(true);
  assert(v.speedKmh >= 50);
  const launchTicks = v.tick - 120;
  for (let i = 0; i < 120; i++) step(v.speedKmh < 60, 0, i < 60 ? dir : -dir);
  for (let i = 0; i < 72; i++) step(false, 0, dir, 1);
  for (let i = 0; i < 800 && v.forwardSpeedMs > -4; i++) step(false, 1, i < 80 ? -dir : 0);
  assert(v.forwardSpeedMs <= -4);
  for (let i = 0; i < 120; i++) step(false, 1, i < 60 ? dir : -dir);
  for (let i = 0; i < 360 && v.forwardSpeedMs < 3; i++) step(true);
  assert(v.forwardSpeedMs >= 3 && v.totalCollisions === 0);
  return {
    preset: v.presetId,
    mode: v.drivingMode,
    surface: v.dominantSurface,
    digital,
    dir,
    launchTicks,
    counts,
    peakDrive,
    peakBrake,
    front,
    rear,
    peakBody,
    peakYaw,
  };
}

const rows = [];
for (const baseSurface of SURFACE_TAGS) {
  const sim = await HeadlessSimulation.create({
    seed: CENTER_SEED,
    layout: {
      ...WHITEBOX_TEST_TRACK,
      baseSurface,
      halfExtentM: 1000,
      walls: [],
      curbs: [],
      cones: [],
      surfacePads: [],
    },
  });
  try {
    for (const id of VEHICLE_PRESET_ORDER) {
      sim.setPresetById(id);
      for (const mode of DRIVING_MODE_ORDER) {
        sim.setDrivingMode(mode);
        for (const digital of [false, true])
          for (const dir of [-1, 1]) rows.push(exercise(sim, digital, dir));
      }
    }
  } finally {
    sim.dispose();
  }
}
const folder = 'artifacts/low-speed';
mkdirSync(folder, { recursive: true });
writeFileSync(
  folder + '/results.json',
  JSON.stringify({ commit: sourceRevision(), seed: CENTER_SEED, rows }, null, 2) + '\n',
);
const failed = rows.filter(
  (r) =>
    r.counts.scrub + r.counts.spin + r.counts.slide + r.counts.lock > 0 ||
    r.peakDrive > 0.15 ||
    r.peakBrake > 0.15 ||
    r.front >= 0.12 ||
    r.rear >= 0.12,
);
console.log(rows.length, 'runs,', failed.length, 'failed');
for (const key of ['peakDrive', 'peakBrake', 'front', 'rear', 'peakBody', 'peakYaw'] as const) {
  const top = rows.reduce((a, b) => (a[key] > b[key] ? a : b));
  console.log(
    key,
    top[key].toFixed(4),
    top.preset,
    top.mode,
    top.surface,
    top.digital,
    top.dir,
    rows.filter((r) => r[key] >= 0.12).length,
  );
}
if (!process.argv.includes('--measure-only'))
  assert.equal(failed.length, 0, JSON.stringify(failed[0]));
