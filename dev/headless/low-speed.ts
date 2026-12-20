import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core/simulation';
import { CENTER_SEED } from '../../src/data/skills-course';
import { WHITEBOX_TEST_TRACK } from '../../src/data/whitebox-track';
import { keyThrottle } from '../../src/input/key-throttle';
import {
  DRIVING_MODE_ORDER,
  VEHICLE_PRESETS,
  VEHICLE_PRESET_ORDER,
} from '../../src/shared/presets';
import { isRollingSpeed, ROLLING_LIMIT_KMH } from '../../src/shared/tire-feedback';
import { applyUpgradeLoadout, DEFAULT_UPGRADE_LOADOUT } from '../../src/shared/upgrades';
import { rollingError } from './rolling-check';
import { checkRecovery } from './rolling-recovery';
import { SURFACE_TAGS } from '../../src/shared/surfaces';
import { makeInput, detectSnapshotAnomalies } from './scenarios';
import { sourceRevision } from './revision';

const stress = process.argv.includes('--stress');
const tuned = { turbo: 2, tires: 2, brakes: 2, suspension: 2 } as const;

function exercise(sim: HeadlessSimulation, digital: boolean, dir: number) {
  sim.reset(CENTER_SEED);
  const v = sim.getSnapshot();
  const counts = { quiet: 0, scrub: 0, spin: 0, slide: 0, lock: 0 };
  let peakDrive = 0,
    peakBrake = 0,
    front = 0,
    rear = 0,
    peakBody = 0,
    peakYaw = 0,
    peakSpeed = 0,
    lowTicks = 0;
  const elasticLimit = sim.getPreset().tire.slipRatioPlateauStart;
  let firstError: string | null = null;
  let pedal = 0;
  function step(gas: boolean, brake = 0, steer = 0, handbrake = 0) {
    pedal = gas ? (digital ? keyThrottle(pedal, v, steer) : 1) : 0;
    sim.step(makeInput(pedal, brake, steer, handbrake, digital));
    assert.equal(detectSnapshotAnomalies(v).length, 0);
    peakSpeed = Math.max(peakSpeed, v.speedKmh);
    if (!isRollingSpeed(v.speedMs)) return;
    lowTicks++;
    if (!firstError) {
      const problem = rollingError(v, elasticLimit);
      if (problem) firstError = v.tick + ': ' + problem;
    }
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
  const launchPedal = pedal;
  for (let i = 0; i < 120; i++) step(v.speedKmh < 60, 0, i < 60 ? dir : -dir);
  for (let i = 0; i < 72; i++) step(false, 0, dir, 1);
  for (let i = 0; i < 800 && v.forwardSpeedMs > -4; i++) step(false, 1, i < 80 ? -dir : 0);
  assert(v.forwardSpeedMs <= -4);
  for (let i = 0; i < 120; i++) step(false, 1, i < 60 ? dir : -dir);
  for (let i = 0; i < 360 && v.forwardSpeedMs < 3; i++) step(true);
  assert(v.forwardSpeedMs >= 3);
  if (stress) {
    for (let i = 0; i < 2400 && v.speedKmh < ROLLING_LIMIT_KMH; i++) step(true);
    assert.equal(Math.round(v.speedKmh), ROLLING_LIMIT_KMH);
    for (let i = 0; i < 120; i++) step(false, 1, -dir);
    // Keep turning through a full stop and a change of direction. Include
    // acceleration against the handbrake and a long reverse with opposite lock.
    for (let i = 0; i < 480; i++) step(v.speedKmh < 62, 0, dir);
    for (let i = 0; i < 240; i++) step(v.speedKmh < 62, 0, -dir, 1);
    for (let i = 0; i < 1280; i++)
      step(false, Number(v.forwardSpeedMs > -17.4), i < 800 ? dir : -dir);
    for (let i = 0; i < 600; i++) step(v.forwardSpeedMs < 17.4, 0, dir);
  }
  const label = [v.presetId, v.drivingMode, v.dominantSurface, digital, dir].join(' ');
  assert.equal(v.totalCollisions, 0, label);
  assert.equal(lowTicks, v.tick, label + ' exceeded the protected band at ' + peakSpeed);
  return {
    preset: v.presetId,
    mode: v.drivingMode,
    surface: v.dominantSurface,
    digital,
    dir,
    launchTicks,
    launchPedal,
    firstError,
    peakSpeed,
    lowTicks,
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
      testBoxSpawnPos: { x: 800, y: 5.5, z: 800 },
      walls: [],
      curbs: [],
      cones: [],
      surfacePads: [],
    },
  });
  try {
    for (const id of VEHICLE_PRESET_ORDER) {
      for (const parts of [DEFAULT_UPGRADE_LOADOUT, tuned]) {
        const spec = applyUpgradeLoadout(VEHICLE_PRESETS[id], parts);
        sim.loadPreset(spec.preset);
        sim.setWetRailGripMult(spec.comfort.wetRailGripMult);
        for (const mode of DRIVING_MODE_ORDER) {
          sim.setDrivingMode(mode);
          for (const digital of [false, true]) {
            for (const dir of [-1, 1]) {
              const row = exercise(sim, digital, dir);
              assert.equal(row.surface, baseSurface);
              const recovery = stress ? checkRecovery(sim, digital, dir) : null;
              rows.push({ ...row, tuned: parts === tuned, recovery });
            }
          }
        }
      }
    }
  } finally {
    sim.dispose();
  }
}
const folder = 'artifacts/low-speed';
mkdirSync(folder, { recursive: true });
writeFileSync(
  folder + (stress ? '/stress.json' : '/results.json'),
  JSON.stringify({ commit: sourceRevision(), seed: CENTER_SEED, rows }, null, 2) + '\n',
);
const failed = rows.filter((r) => r.firstError || r.recovery?.firstError);
console.log(
  rows.length,
  'runs,',
  rows.reduce((ticks, r) => ticks + r.lowTicks, 0),
  'low-speed ticks,',
  failed.length,
  'failed',
);
for (const key of ['peakDrive', 'peakBrake', 'front', 'rear', 'peakSpeed'] as const) {
  console.log(key, Math.max(...rows.map((r) => r[key])).toFixed(4));
}
if (stress)
  console.log(
    'After high-speed skids:',
    rows.reduce((n, r) => n + r.recovery!.checked, 0),
    'ticks',
  );
if (!process.argv.includes('--measure-only'))
  assert.equal(failed.length, 0, JSON.stringify(failed[0]));
