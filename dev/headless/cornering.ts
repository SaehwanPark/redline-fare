import { keyboardTurns } from './keyboard-turns';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core';
import { WHITEBOX_TEST_TRACK } from '../../src/data/whitebox-track';
import { clamp, radToDeg, yawFromQuat } from '../../src/shared/math';
import { makeInput } from './scenarios';

const seed = 20261219;
const layout = {
  ...WHITEBOX_TEST_TRACK,
  halfExtentM: 1500,
  walls: [],
  curbs: [],
  cones: [],
  surfacePads: [],
};
const sim = await HeadlessSimulation.create({
  layout,
  seed,
  presetId: 'ff_compact',
  drivingMode: 'Comfort',
});
const v = sim.getSnapshot();
type Trial = 'step' | 'arc' | 'lane' | 'reverse';
function trial(speed: number, kind: Trial, input: number) {
  sim.reset(seed);
  sim.teleportToPose(0, 900, 0);
  const target = speed / 3.6;
  for (let t = 0; t < 6000 && v.speedMs < target; t++) sim.step(makeInput(1, 0, 0, 0, false));
  assert(Math.abs(v.speedMs - target) < 0.06, 'entry ' + v.speedKmh);
  const startZ = v.position.z,
    startX = v.position.x,
    entry = v.speedKmh;
  const dir = Math.sign(input);
  const radius = speed === 50 ? 24 : (target * target) / 4.5;
  const length = target * 2.1;
  function lane(s: number) {
    const t = clamp(s / length, 0, 1);
    return 3.6 * dir * t * t * (3 - 2 * t);
  }
  let maxError = 0,
    peakSlip = 0,
    peakYaw = 0,
    minSpeed = entry,
    maxFront = 0,
    signChanges = 0,
    previous = 0,
    peakRecovery = 0,
    travel = 0;
  const ticks =
    kind === 'step'
      ? 120
      : kind === 'arc'
        ? Math.round(120 * (speed === 50 ? (Math.PI * radius) / (2 * target) : 3))
        : 480;
  for (let i = 0; i < ticks; i++) {
    const left = startX - v.position.x,
      forward = startZ - v.position.z;
    const yaw = yawFromQuat(v.rotation);
    const angle = Math.atan2(forward, radius - dir * left);
    const look = target * 0.55;
    const ahead = angle + look / radius;
    const dx =
      kind === 'lane' ? lane(forward + look) - left : dir * radius * (1 - Math.cos(ahead)) - left;
    const dz = kind === 'lane' ? look : radius * Math.sin(ahead) - forward;
    const error = Math.atan2(dx, dz) - yaw;
    const steer =
      kind === 'step'
        ? input
        : kind === 'reverse'
          ? i < 60
            ? input
            : i < 120
              ? -input
              : 0
          : clamp(error * 2.6, -1, 1);
    sim.step(
      makeInput(
        kind === 'step' || kind === 'reverse'
          ? 0.22
          : clamp(0.16 + (target - v.speedMs) * 0.8, 0, 1),
        0,
        steer,
        0,
        false,
      ),
    );
    assert(v.uprightDot > 0.94 && Number.isFinite(v.speedMs) && v.totalCollisions === 0);
    const x = startX - v.position.x,
      z = startZ - v.position.z;
    const offset =
      kind === 'lane'
        ? x - lane(z)
        : kind === 'reverse'
          ? x
          : Math.hypot(radius - dir * x, z) - radius;
    maxError = Math.max(maxError, Math.abs(offset));
    peakSlip = Math.max(peakSlip, Math.abs(v.slipAngleDeg));
    peakYaw = Math.max(peakYaw, Math.abs(v.yawRateRadS));
    minSpeed = Math.min(minSpeed, v.speedKmh);
    maxFront = Math.max(maxFront, Math.abs(radToDeg(v.wheels[0].slipAngleRad)));
    travel += v.speedMs / 120;
    if ((kind === 'lane' || kind === 'reverse') && i >= (kind === 'lane' ? 300 : 180)) {
      peakRecovery = Math.max(peakRecovery, Math.abs(v.yawRateRadS));
      if (Math.abs(v.yawRateRadS) > 0.04) {
        if (previous * v.yawRateRadS < 0) signChanges++;
        previous = v.yawRateRadS;
      }
    }
  }
  const yawDeg = radToDeg(yawFromQuat(v.rotation));
  return {
    kind,
    speed,
    input,
    entry,
    exit: v.speedKmh,
    minSpeed,
    yawDeg,
    degPerM: yawDeg / travel,
    steer: radToDeg(v.steeringAngleRad),
    front: radToDeg(v.wheels[0].slipAngleRad),
    rear: radToDeg(v.wheels[2].slipAngleRad),
    maxFront,
    peakSlip,
    peakYaw,
    maxError,
    peakRecovery,
    signChanges,
  };
}
const rows: ReturnType<typeof trial>[] = [];
try {
  for (const dir of [1, -1]) {
    for (const amount of [0.25, 0.5, 0.75, 1]) rows.push(trial(50, 'step', dir * amount));
    for (const speed of [50, 70, 90, 120]) {
      rows.push(trial(speed, 'arc', dir));
      if (speed > 50)
        for (const kind of ['lane', 'reverse'] as const) rows.push(trial(speed, kind, dir));
    }
  }
  mkdirSync('artifacts', { recursive: true });
  keyboardTurns(sim, seed, process.argv.includes('--measure-only'));
} finally {
  sim.dispose();
}
mkdirSync('artifacts', { recursive: true });
writeFileSync('artifacts/cornering.json', JSON.stringify(rows, null, 2));
console.table(
  rows
    .filter((r) => r.input > 0)
    .map((r) =>
      Object.fromEntries(
        Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(2) : v]),
      ),
    ),
);

if (!process.argv.includes('--measure-only')) {
  for (const dir of [-1, 1]) {
    const steps = rows.filter((r) => r.kind === 'step' && Math.sign(r.input) === dir);
    let previous = 0;
    for (const r of steps) {
      assert(dir * r.yawDeg > previous + 0.5);
      previous = dir * r.yawDeg;
      assert(r.maxFront < 10 && r.exit >= 49);
    }
    assert(previous > 32);
  }
  for (const r of rows) {
    assert(r.peakSlip < 10 && r.peakYaw < 1.2);
    if (r.kind === 'arc' || r.kind === 'lane') {
      assert(r.maxError < (r.speed === 50 ? 1 : 0.5));
      assert(r.minSpeed >= r.speed - 2.5);
    }
    if (r.kind === 'reverse' || r.kind === 'lane') {
      assert(r.signChanges === 0 && r.peakRecovery < 0.1);
      assert(Math.abs(r.yawDeg) < (r.kind === 'reverse' ? 10 : 1));
    }
  }
}
