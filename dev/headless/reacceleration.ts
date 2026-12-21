import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core/simulation';
import { WHITEBOX_TEST_TRACK } from '../../src/data/whitebox-track';
import { keyThrottle } from '../../src/input/key-throttle';
import { radToDeg } from '../../src/shared/math';
import {
  DRIVING_MODE_ORDER,
  VEHICLE_PRESETS,
  VEHICLE_PRESET_ORDER,
} from '../../src/shared/presets';
import { SURFACE_TAGS } from '../../src/shared/surfaces';
import { FIXED_DT } from '../../src/shared/types';
import { applyUpgradeLoadout, DEFAULT_UPGRADE_LOADOUT } from '../../src/shared/upgrades';
import { makeInput } from './scenarios';
import { sourceRevision } from './revision';

const seed = 20261220;
const stress = process.argv.includes('--stress');
const balance = process.argv.includes('--balance');
const repeat = process.argv.includes('--repeat');
assert(!(repeat && balance), 'Choose repeated lifts or steady arcs');
const tuned = { turbo: 2, tires: 2, brakes: 2, suspension: 2 } as const;
// Entry speed, time off W, steering command and duration after reapplying W (ticks).
const turns = [
  [35, 12, 1, 45],
  [50, 24, -1, 36],
  [64, 12, 1, 24],
  [70, 12, -1, 18],
  [50, 36, 0.3, 90],
  [65, 18, -0.22, 90],
  [78, 36, 0.15, 90],
  [90, 12, -0.1, 72],
  [70, 12, 0, 60],
] as const;
// A second, 150 ms lift during the turn, before steering starts to unwind.
const repeated = [35, 50, 60, 65, 70, 78].flatMap((speed) => [
  [speed, 18, 0.22, 124] as const,
  [speed, 12, -0.35, 96] as const,
  [speed, 9, 0.6, 80] as const,
  [speed, 6, -1, 60] as const,
  [speed, 18, 1, 135] as const,
]);
// Hold a graduated input for one second. Leave time for steering to settle
// before comparing yaw to the path of a car rolling without lateral slip.
const arcs = [
  [22, 12, 0.32, 120],
  [30, 12, -0.24, 120],
  [35, 18, 0.23, 120],
  [40, 18, -0.2, 120],
  [50, 18, 0.17, 120],
  [58, 18, -0.14, 120],
  [65, 18, -0.12, 120],
  [78, 18, 0.1, 120],
  [90, 18, -0.085, 120],
] as const;

function run(sim: HeadlessSimulation, speed: number, lift: number, steer: number, hold: number) {
  sim.reset(seed);
  const v = sim.getSnapshot();
  const { tire, frontAxleZM, rearAxleZM } = sim.getPreset();
  const input = makeInput(0, 0, 0, 0, Math.abs(steer) === 1);
  for (let i = 0; i < 120; i++) sim.step(input);
  for (let i = 0; i < 2400 && v.speedKmh < speed; i++) {
    input.throttle = keyThrottle(input.throttle, v, 0);
    sim.step(input);
  }
  assert(v.speedKmh >= speed);
  let bias = 0,
    yaw = 0,
    targetYaw = 0,
    entry = 0,
    peakSlip = 0,
    over = 0,
    front = 0,
    rear = 0,
    body = 0,
    heading = 0,
    tailYaw = 0,
    tailSlip = 0,
    peakYaw = 0,
    exit = 0,
    tcs = 0;
  const cues = { quiet: 0, scrub: 0, spin: 0, lock: 0, slide: 0 };
  // Steer on lift, then reapply the accelerator through the turn and out onto the straight.
  for (let i = -lift; i < hold + 180; i++) {
    if (i === 0) entry = v.speedKmh;
    input.steer = i < hold ? steer : 0;
    const offGas = i < 0 || (repeat && i >= 36 && i < 54);
    input.throttle = offGas ? 0 : keyThrottle(input.throttle, v, input.steer);
    sim.step(input);
    assert(Number.isFinite(v.speedMs) && v.totalCollisions === 0 && v.uprightDot > 0.94);
    cues[v.tireCue]++;
    if (v.tcsActive) tcs++;
    let slip = 0;
    for (const w of v.wheels) {
      if (!w.grounded) continue;
      slip = Math.max(slip, w.slipRatio);
      if (w.index < 2) front = Math.max(front, Math.abs(w.slipAngleRad));
      else rear = Math.max(rear, Math.abs(w.slipAngleRad));
    }
    if (slip > tire.slipRatioPlateauStart + 1e-6) over++;
    peakSlip = Math.max(peakSlip, slip);
    body = Math.max(body, Math.abs(v.slipAngleDeg));
    peakYaw = Math.max(peakYaw, Math.abs(v.yawRateRadS));
    heading += radToDeg(v.yawRateRadS * FIXED_DT) * Math.sign(steer);
    if (balance && i >= 30 && i < hold) {
      const [fl, fr, rl, rr] = v.wheels;
      bias += (fl.slipAngleRad + fr.slipAngleRad - rl.slipAngleRad - rr.slipAngleRad) * 0.5;
      yaw += v.yawRateRadS * FIXED_DT;
      targetYaw +=
        (v.speedMs * Math.tan(v.steeringAngleRad) * FIXED_DT) / (frontAxleZM + rearAxleZM);
    }
    if (i === hold) exit = v.speedKmh;
    if (i >= hold + 90) {
      tailYaw = Math.max(tailYaw, Math.abs(v.yawRateRadS));
      tailSlip = Math.max(tailSlip, Math.abs(v.slipAngleDeg));
    }
  }
  return {
    id: v.presetId,
    surface: v.dominantSurface,
    speed,
    lift,
    steer,
    hold,
    biasDeg: balance ? (radToDeg(bias) * Math.sign(steer)) / (hold - 30) : null,
    yawRatio: balance ? yaw / targetYaw : null,
    entry,
    exit,
    end: v.speedKmh,
    cues,
    peakSlip,
    over,
    front,
    rear,
    body,
    peakYaw,
    heading,
    tailYaw,
    tailSlip,
    tcs,
  };
}

const trials = balance ? arcs : repeat ? repeated : turns;
const rows = [];
for (const baseSurface of SURFACE_TAGS) {
  const sim = await HeadlessSimulation.create({
    seed,
    layout: {
      ...WHITEBOX_TEST_TRACK,
      baseSurface,
      halfExtentM: 1500,
      testBoxSpawnPos: { x: 1400, y: 6, z: 1400 },
      walls: [],
      curbs: [],
      cones: [],
      surfacePads: [],
    },
  });
  try {
    for (const id of VEHICLE_PRESET_ORDER) {
      for (const parts of stress ? [DEFAULT_UPGRADE_LOADOUT, tuned] : [DEFAULT_UPGRADE_LOADOUT]) {
        const spec = applyUpgradeLoadout(VEHICLE_PRESETS[id], parts);
        sim.loadPreset(spec.preset);
        sim.setWetRailGripMult(spec.comfort.wetRailGripMult);
        for (const mode of stress ? DRIVING_MODE_ORDER : (['Comfort'] as const)) {
          sim.setDrivingMode(mode);
          for (const [speed, lift, steer, hold] of trials) {
            rows.push({ ...run(sim, speed, lift, steer, hold), mode, parts });
          }
        }
      }
    }
  } finally {
    sim.dispose();
  }
}
const folder = 'artifacts/reacceleration';
mkdirSync(folder, { recursive: true });
writeFileSync(
  folder +
    (balance ? '/balance-' : repeat ? '/repeat-' : '/') +
    (stress ? 'stress.json' : 'results.json'),
  JSON.stringify({ commit: sourceRevision(), seed, repeat, balance, rows }, null, 2) + '\n',
);
console.log({
  runs: rows.length,
  over: rows.filter((r) => r.over).length,
  scrub: rows.filter((r) => r.cues.scrub).length,
  spin: rows.filter((r) => r.cues.spin).length,
  slide: rows.filter((r) => r.cues.slide).length,
  tail: rows.filter((r) => r.tailYaw > 0.05).length,
});
for (const r of rows) {
  const info = JSON.stringify(r);
  assert(!r.over && !r.cues.scrub && !r.cues.spin && !r.cues.lock && !r.cues.slide, info);
  assert(r.front <= 0.11001 && r.rear < 0.1 && r.body < 8, info);
  assert(r.tailYaw < 0.05 && r.tailSlip < 0.5, info);
  // An assist that simply cuts all power or suppresses steering must fail.
  assert(r.end > r.entry + (repeat ? 1 : 2) && (!r.steer || r.heading > 4), info);
  assert(r.end > r.exit + 2, info);
  if (r.yawRatio !== null && r.biasDeg !== null) {
    assert(Math.abs(r.biasDeg) < 1, info);
    assert(r.yawRatio > (r.speed <= 65 ? 0.8 : 0.7) && r.yawRatio < 1.2, info);
  }
}
if (balance) {
  for (const [speed] of arcs) {
    const group = rows.filter((r) => r.speed === speed);
    const error = group.reduce((sum, r) => sum + Math.abs(1 - r.yawRatio!), 0) / group.length;
    console.log(
      speed,
      'km/h',
      group.length,
      'runs, mean yaw error',
      (100 * error).toFixed(2) + '%',
    );
    assert(error < (speed <= 65 ? 0.1 : 0.12));
  }
}
