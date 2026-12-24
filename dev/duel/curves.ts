import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { configurations, protocol, type Measurement } from './dynamometer';

const saved = 'docs/data/competition/duel-limits.json.gz';
const generated = 'src/data/generated/guide-limits.json';
const source = process.argv[3] ?? saved;
const read = (path: string) => gunzipSync(readFileSync(path)).toString('utf8');
const raw = read(source);
const report: { protocol: typeof protocol; repeats: number; runs: Measurement[] } = JSON.parse(raw);
const plan = configurations();
assert.deepEqual(report.protocol, protocol);
assert.equal(report.repeats, 2);
assert.equal(report.runs.length, plan.length);

interface Curves {
  springs: number[];
  mu: number[];
  brakes: number[];
  torque: number[];
  lateral: number[][];
  braking: number[][];
  launch: number[];
  assisted: number[][];
}
const profiles: Record<string, Curves> = {};
const set = <T>(items: T[], i: number, value: T) => {
  if (items[i] !== undefined) assert.deepEqual(value, items[i]);
  else items[i] = value;
};
let bands = 0,
  maxDifference = 0,
  accepted = 0;
for (const [i, row] of report.runs.entries()) {
  const { preset: p, mode, parts, assists, physics } = row;
  assert.deepEqual({ preset: p, mode, parts, assists, physics }, plan[i]);
  assert.match(row.trace, /^[a-f0-9]{64}$/);
  assert(row.launchKmh > 0);
  assert.deepEqual(
    row.bands.map((b) => b.entry),
    p.track ? protocol.legends : protocol.road,
  );
  const lateral: number[] = [],
    braking: number[] = [];
  for (const b of row.bands) {
    assert(b.accepted >= 1 && b.accepted <= protocol.steering.length);
    assert(protocol.steering.includes(b.steer) && b.slip >= 0 && b.slip <= protocol.slipDeg);
    assert(b.asymmetry >= 0 && b.asymmetry < 0.05 * b.lateral);
    assert(b.lateral > 0 && b.brake > 0);
    assert(b.lateralKmh > (lateral.at(-2) ?? 0) / 10 && b.lateralKmh <= b.entry);
    assert(b.brakeKmh > (braking.at(-2) ?? 0) / 10 && b.brakeKmh <= b.entry);
    if (!p.track) assert(b.lateralDown === 0 && b.brakeDown === 0);
    else assert(b.lateralDown > 0 && b.brakeDown > 0);
    maxDifference = Math.max(maxDifference, b.asymmetry);
    bands++;
    accepted += b.accepted;
    // Pairs of 0.1 km/h, 0.01 m/s². Lateral and brake speeds are distinct.
    lateral.push(Math.round(10 * b.lateralKmh), Math.round(100 * b.lateral));
    braking.push(Math.round(10 * b.brakeKmh), Math.round(100 * b.brake));
  }

  const id = p.track?.model ?? p.id;
  const key = `${id}:${mode}`;
  const profile: Curves = (profiles[key] ??= {
    springs: [],
    mu: [],
    brakes: [],
    torque: [],
    lateral: [],
    braking: [],
    launch: [],
    assisted: [],
  });
  const {
    suspension: s,
    tires: t,
    brakes: b,
    turbo: u,
  } = parts ?? { suspension: 0, tires: 0, brakes: 0, turbo: 0 };
  set(profile.springs, s, p.suspension.springRateNm);
  set(profile.mu, t, p.tire.peakMu);
  set(profile.brakes, b, p.brakeForceMaxN);
  set(profile.torque, u, p.drivetrain.peakTorqueNm);
  // Only share curves across parts when all measured points agree.
  const corner = 3 * s + t,
    stop = 3 * corner + b;
  set(profile.braking, stop, braking);
  if (assists.response === 100 && assists.countersteer === 100 && assists.stability === 100) {
    set(profile.lateral, corner, lateral);
    set(profile.launch, 3 * stop + u, Math.round(10 * row.launchKmh));
  } else {
    const { response, countersteer } = assists;
    const offset = response === 50 ? 0 : response === 150 ? 1 : countersteer === 0 ? 2 : 3;
    set(profile.assisted, (s === 2 ? 4 : 0) + offset, lateral);
  }
}
assert.equal(Object.keys(profiles).length, 29);
for (const profile of Object.values(profiles)) {
  const road = profile.springs.length === 3;
  assert.equal(profile.lateral.filter(Boolean).length, road ? 9 : 1);
  assert.equal(profile.braking.filter(Boolean).length, road ? 27 : 1);
  assert.equal(profile.launch.filter(Boolean).length, road ? 81 : 1);
  assert.equal(profile.assisted.filter(Boolean).length, road ? 8 : 0);
}
const output =
  JSON.stringify({
    road: protocol.roadPhysics,
    legends: protocol.legendPhysics,
    setup: protocol.legendSetup,
    profiles,
  }) + '\n';
if (process.argv[2] === '--write') {
  writeFileSync(generated, output);
  if (source !== saved) writeFileSync(saved, readFileSync(source));
} else {
  assert.equal(readFileSync(generated, 'utf8'), output);
  if (source !== saved)
    assert(read(saved) === raw, 'The repeated sweeps differ from the archived measurements');
}
console.log({ configurations: plan.length, bands, accepted, maxDifference, bytes: output.length });
