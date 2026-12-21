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
import { FIXED_DT } from '../../src/shared/types';
import { applyUpgradeLoadout, DEFAULT_UPGRADE_LOADOUT } from '../../src/shared/upgrades';
import { isRollingSpeed } from '../../src/shared/tire-feedback';
import { makeInput } from './scenarios';
import { sourceRevision } from './revision';

const seed = 20261219;
const tuned = { turbo: 2, tires: 2, brakes: 2, suspension: 2 } as const;

// Hold the physical key well past the first two shifts. Then lift and
// reapply it at speed, without changing pose or resetting the drivetrain.
function run(sim: HeadlessSimulation) {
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
    pedalChange = 0;
  for (let i = 0; i < 120; i++) sim.step(input);
  for (let i = 1; i <= 2520; i++) {
    const previous = input.throttle;
    const held = i <= 2160 || i > 2280;
    input.throttle = held ? keyThrottle(previous, v, 0) : 0;
    sim.step(input);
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
    if (v.tcsActive) tcs++;
    if (held && previous > 0 && i <= 2160) {
      pedalMin = Math.min(pedalMin, input.throttle);
      pedalMax = Math.max(pedalMax, input.throttle);
      pedalChange = Math.max(pedalChange, Math.abs(input.throttle - previous));
    }
  }
  assert.equal(v.totalCollisions, 0);
  assert(at90 > 0 && v.uprightDot > 0.9 && Number.isFinite(peak));
  return {
    id: v.presetId,
    mode: v.drivingMode,
    surface: v.dominantSurface,
    counts,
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
for (const baseSurface of SURFACE_TAGS) {
  const sim = await HeadlessSimulation.create({
    seed,
    layout: {
      ...WHITEBOX_TEST_TRACK,
      baseSurface,
      halfExtentM: 1800,
      testBoxSpawnPos: { x: 1550, y: 6, z: 1550 },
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
          const row = run(sim);
          assert.equal(row.surface, baseSurface);
          rows.push({ ...row, tuned: parts === tuned });
        }
      }
    }
  } finally {
    sim.dispose();
  }
}
const folder = 'artifacts/straight';
mkdirSync(folder, { recursive: true });
writeFileSync(
  folder + '/results.json',
  JSON.stringify({ commit: sourceRevision(), seed, rows }, null, 2) + '\n',
);
const failed = rows.filter(
  (r) => r.counts.spin || r.counts.slide || r.counts.lock || r.longest > 30,
);
console.log(
  rows.length,
  'runs,',
  failed.length,
  'failed, peak slip',
  Math.max(...rows.map((r) => r.peakSlip)),
  'longest warning (ticks)',
  Math.max(...rows.map((r) => r.longest)),
);
if (!process.argv.includes('--measure-only'))
  assert.equal(failed.length, 0, JSON.stringify(failed[0]));
