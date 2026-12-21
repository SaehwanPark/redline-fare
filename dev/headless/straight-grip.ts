import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core/simulation';
import { WHITEBOX_TEST_TRACK } from '../../src/data/whitebox-track';
import { keyThrottle } from '../../src/input/key-throttle';
import {
  DRIVING_MODE_ORDER,
  VEHICLE_PRESETS,
  VEHICLE_PRESET_ORDER,
} from '../../src/shared/presets';
import { SURFACE_TAGS } from '../../src/shared/surfaces';
import { FIXED_DT, type SurfaceTag } from '../../src/shared/types';
import {
  applyUpgradeLoadout,
  DEFAULT_UPGRADE_LOADOUT,
  type UpgradeLoadout,
} from '../../src/shared/upgrades';
import { isRollingSpeed } from '../../src/shared/tire-feedback';
import { makeInput } from './scenarios';
import { sourceRevision } from './revision';

const seed = 20261219;
const stress = process.argv.includes('--stress');
const tuned = { turbo: 2, tires: 2, brakes: 2, suspension: 2 } as const;

function loadouts(): UpgradeLoadout[] {
  const result: UpgradeLoadout[] = [];
  const levels = [0, 1, 2] as const;
  // Service brakes are never applied in this test.
  for (const suspension of levels)
    for (const turbo of levels)
      for (const tires of levels) result.push({ suspension, turbo, tires, brakes: 0 });
  return result;
}

// Apply the same 120 Hz pedal as the keyboard adapter for 18 s, lift
// for 1 s and resume without resetting the pose or the drivetrain.
function run(sim: HeadlessSimulation, patch: SurfaceTag | null, approach: number) {
  sim.reset(seed);
  const v = sim.getSnapshot();
  const limit = sim.getPreset().tire.slipRatioPlateauStart;
  const input = makeInput();
  const counts = { quiet: 0, scrub: 0, spin: 0, lock: 0, slide: 0 };
  let first = 0,
    last = 0,
    longest = 0,
    streak = 0,
    peakSlip = 0,
    over = 0,
    tcs = 0,
    at50 = 0,
    at90 = 0,
    at100 = 0,
    peak = 0,
    pedalMin = 1,
    pedalMax = 0,
    pedalChange = 0,
    entry = 0,
    entryKmh = 0,
    exit = 0,
    recovered = 0,
    pedalOut = 0;
  const ticks = stress && !patch ? 4800 : 2520;
  for (let i = 0; i < 120; i++) sim.step(input);
  for (let i = 1; i <= ticks; i++) {
    const previous = input.throttle;
    const held = i <= 2160 || i > 2280;
    input.throttle = held ? keyThrottle(previous, v, 0) : 0;
    sim.step(input);
    if (patch) {
      const onPatch = v.wheels.some((w) => w.grounded && w.surface === patch);
      if (!entry && onPatch) {
        entry = i;
        entryKmh = v.speedKmh;
      }
      if (entry && !onPatch && !exit) exit = i;
      if (exit && i === exit + 60) {
        pedalOut = input.throttle;
        // A shorter approach may still leave a high-torque car in second.
        const available = Math.min(1, v.wheelThrottleLimit * 0.9);
        assert(pedalOut >= available - 0.05, 'Pedal did not recover on dry pavement');
      }
    }
    if (!at50 && v.speedKmh >= 50) at50 = i * FIXED_DT;
    if (!at90 && v.speedKmh >= 90) at90 = i * FIXED_DT;
    if (!at100 && v.speedKmh >= 100) at100 = i * FIXED_DT;
    peak = Math.max(peak, v.speedKmh);
    if (isRollingSpeed(v.speedMs)) {
      assert.equal(v.tireCue, 'quiet');
      continue;
    }
    counts[v.tireCue]++;
    if (v.tireCue !== 'quiet') {
      if (!first) first = v.speedKmh;
      last = v.speedKmh;
      longest = Math.max(longest, ++streak);
    } else streak = 0;
    let slip = 0;
    for (const w of v.wheels) if (w.grounded) slip = Math.max(slip, w.slipRatio);
    peakSlip = Math.max(peakSlip, slip);
    if (slip > limit + 1e-6) over++;
    if (patch && (v.tireCue !== 'quiet' || slip > limit + 1e-6)) {
      assert(entry > 0, 'Lost traction before the surface change');
      recovered = i - entry + 1;
    }
    if (v.tcsActive) tcs++;
    if (previous > 0 && i <= 2160) {
      pedalMin = Math.min(pedalMin, input.throttle);
      pedalMax = Math.max(pedalMax, input.throttle);
      pedalChange = Math.max(pedalChange, Math.abs(input.throttle - previous));
    }
  }
  assert.equal(v.totalCollisions, 0);
  assert(at90 > 0 && at100 > 0 && v.uprightDot > 0.9 && Number.isFinite(peak));
  assert(pedalChange <= 0.04 + 1e-6);
  if (patch) {
    assert(entryKmh > 0 && exit > entry && pedalOut > 0);
    if (!stress) assert(entryKmh > 80 && pedalOut >= 0.99);
  }
  return {
    id: v.presetId,
    mode: v.drivingMode,
    surface: v.dominantSurface,
    counts,
    patch,
    approach,
    entryKmh,
    recovered,
    pedalOut,
    first,
    last,
    longest,
    peakSlip,
    over,
    tcs,
    at50,
    at90,
    at100,
    peak,
    pedalMin,
    pedalMax,
    pedalChange,
  };
}

const rows = [];
const standard = [DEFAULT_UPGRADE_LOADOUT, tuned];
const distances = stress ? [20, 30, 40, 50, 60, 90, 120, 160] : [73];
for (const surface of SURFACE_TAGS) {
  for (const approach of surface === 'asphalt' ? [0] : [0, ...distances]) {
    const patch = approach ? surface : null;
    const baseSurface = patch ? 'asphalt' : surface;
    const sim = await HeadlessSimulation.create({
      seed,
      layout: {
        ...WHITEBOX_TEST_TRACK,
        baseSurface,
        halfExtentM: 3600,
        testBoxSpawnPos: { x: 3200, y: 6, z: 3200 },
        walls: [],
        curbs: [],
        cones: [],
        // From z=80 approach 54 m of lower grip at speed and drive off
        // the far edge without letting go. Start timing at the first tire.
        surfacePads: patch
          ? [
              {
                id: 'strip',
                label: 'strip',
                surface: patch,
                centerX: 0,
                centerZ: WHITEBOX_TEST_TRACK.spawnPos.z - approach - 27,
                halfWidthX: 150,
                halfLengthZ: 27,
              },
            ]
          : [],
      },
    });
    try {
      const partsList = stress && !patch ? loadouts() : standard;
      for (const id of VEHICLE_PRESET_ORDER) {
        for (const parts of partsList) {
          const spec = applyUpgradeLoadout(VEHICLE_PRESETS[id], parts);
          sim.loadPreset(spec.preset);
          sim.setWetRailGripMult(spec.comfort.wetRailGripMult);
          for (const mode of DRIVING_MODE_ORDER) {
            sim.setDrivingMode(mode);
            const row = run(sim, patch, approach);
            assert.equal(row.surface, baseSurface);
            rows.push({ ...row, parts });
          }
        }
      }
    } finally {
      sim.dispose();
    }
  }
}

const folder = 'artifacts/straight';
mkdirSync(folder, { recursive: true });
writeFileSync(
  folder + (stress ? '/stress.json' : '/results.json'),
  JSON.stringify({ commit: sourceRevision(), seed, rows }, null, 2) + '\n',
);
const uniform = rows.filter((r) => !r.patch);
const crossings = rows.filter((r) => r.patch);
const failed = rows.filter((r) => {
  if (r.counts.slide || r.counts.lock) return true;
  if (r.patch) return r.recovered * FIXED_DT > 0.125 || (r.entryKmh < 70 && r.counts.spin > 0);
  // Count cumulative excursions too, so intermittent chatter fails even
  // when each pulse is shorter than one HUD refresh (50 ms).
  const allowedSec = stress ? 0.05 : 0;
  return r.counts.spin || r.counts.scrub || r.tcs || r.over * FIXED_DT > allowedSec;
});
console.log({
  uniform: uniform.length,
  warnings: uniform.filter((r) => r.longest > 0).length,
  maxOverTicks: Math.max(...uniform.map((r) => r.over)),
  crossings: crossings.length,
  maxRecoveryTicks: Math.max(...crossings.map((r) => r.recovered)),
  failed: failed.length,
});
if (!process.argv.includes('--measure-only')) {
  // A real step down in traction must still be capable of producing a skid.
  assert(crossings.some((r) => r.counts.spin > 0));
  assert.equal(failed.length, 0, JSON.stringify(failed[0]));
}
