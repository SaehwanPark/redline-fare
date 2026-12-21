// Replay the predeclared 1.24.1 acceptance checks on the published archives,
// using nearest-rank percentiles without rounding or dropping failed rows.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const root = process.argv[2] ?? 'docs/metrics';
const bounds = {
  ff_compact: [0.36, 1, 0.4],
  ff_exec: [0.34, 1.01, 0.4],
  fr_coupe: [0.33, 1.1, 0.4],
  fr_grand: [0.32, 1.14, 0.4],
  awd_hatch: [0.33, 1.1, 0.4],
  awd_rally: [0.32, 1.21, 0.6],
  rr_targa: [0.3, 1.14, 0.5],
  rr_classic: [0.29, 1.19, 0.6],
};
function load(label, matrix = false) {
  const file = label + (matrix ? '-matrix' : '-exercises') + '.json.gz';
  const { runs } = JSON.parse(gunzipSync(readFileSync(join(root, file))).toString());
  const rows = new Map();
  for (const row of runs) {
    const { key } = row;
    assert(!rows.has(key), key);
    assert.equal(row.status, 'pass', key);
    assert.equal(row.maxAir + row.limits.speed + row.limits.vertical, 0, key);
    rows.set(key, row);
  }
  assert.equal(rows.size, matrix ? 144 : 720);
  return rows;
}
function compare(a, b) {
  for (const k of ['car', 'drive', 'mode', 'device', 'tuned', 'pack', 'seed', 'episode', 'parts']) {
    assert.deepEqual(a[k], b[k], a.key + ' ' + k);
  }
}
function quantile(rows, metric, rank) {
  const values = rows.map(metric).sort((a, b) => a - b);
  assert(values.every(Number.isFinite));
  return values[Math.ceil((values.length * rank) / 100) - 1];
}
const base = load('1.24.1', true);
const laps = load('1.25.0', true);
for (const [key, a] of base) {
  const b = laps.get(key);
  compare(a, b);
  assert(b.valid && b.best <= a.best * 1.01 && b.peak >= a.peak * 0.98, key);
}
console.log(laps.size, 'valid lap pairs');
const brakeSlip = (r) => (100 * r.totals.brakeSlipTicks) / r.totals.ticks;
const driveSlip = (r) => (100 * r.totals.driveSlipTicks) / r.totals.ticks;
for (const [before, after] of [
  ['1.24.1', '1.25.0'],
  ['1.25.0-original-hold', '1.25.0-candidate-hold'],
]) {
  const source = load(before);
  for (const suffix of ['', '-fixed']) {
    const label = after + suffix;
    const result = load(label);
    for (const [key, a] of source) {
      const b = result.get(key);
      compare(a, b);
      if (suffix) {
        assert.equal(b.eventTick, a.eventTick, key);
        assert.equal(b.ticks, a.ticks, key);
      }
      if (['step', 'late'].includes(b.episode.kind)) assert(b.worstSide < a.worstSide + 0.5, key);
      if (b.episode.kind === 'brake') assert(b.brakingM > 0, key);
    }
    for (const kind of ['brake', 'exit']) {
      const rows = [...source.values()].filter((r) => r.episode.kind === kind);
      const next = rows.map((r) => result.get(r.key));
      const braking = kind === 'brake';
      const metric = braking ? brakeSlip : driveSlip;
      const pct = braking ? 50 : 95;
      const improvement = quantile(rows, metric, pct) - quantile(next, metric, pct);
      console.log(label, kind, 'percentage points saved', improvement);
      assert(improvement >= (braking ? 20 : 5), label + ' ' + kind);
      for (const [car, [distance, speed, yaw]] of Object.entries(bounds)) {
        const a = rows.filter((r) => r.car === car),
          b = next.filter((r) => r.car === car);
        assert.equal(a.length, 18);
        function guard(get, p, sign, bound) {
          const delta = quantile(b, get, p) - quantile(a, get, p);
          assert(sign * delta <= bound, [label, kind, car, p, delta, bound].join(' '));
        }
        if (braking) {
          for (const p of [50, 95]) guard((r) => r.brakingM, p, 1, distance);
        } else {
          for (const p of [5, 50]) guard((r) => r.exit, p, -1, speed);
          for (const p of [50, 95]) guard((r) => r.section.yawErrorDegS[1], p, 1, yaw);
        }
      }
    }
  }
}

// The controller records come from a clean release ZIP. The key and mouse
// drivers have the same sampling clock as the complete-lap sweep. The pad
// uses a separate 40 Hz reference with real trigger and dead-zone conversion.
function archive(name) {
  return JSON.parse(gunzipSync(readFileSync(join(root, '1.25.0-' + name + '.json.gz'))).toString());
}
const tracks = { gp: 5148, north: 20832, south: 7747 };
function validRuns(rows, count, physics, seed, laps) {
  const runs = new Map();
  for (const r of rows) {
    assert.equal(r.key, [r.id, r.car, r.mode, Number(r.tuned), r.device].join('-'));
    assert(!runs.has(r.key), r.key);
    assert.equal(r.physics, physics);
    assert.equal(r.seed, seed);
    assert.equal(r.driver, 3);
    assert.equal(r.assists, 'default');
    assert(Object.hasOwn(tracks, r.id) && Object.hasOwn(bounds, r.car), r.key);
    assert(['Comfort', 'Sport', 'Drift'].includes(r.mode), r.key);
    assert(['analog', 'keyboard', 'mouse'].includes(r.device), r.key);
    assert.equal(typeof r.tuned, 'boolean');
    assert(r.distance > tracks[r.id] * laps && r.startS < tracks[r.id], r.key);
    assert(r.startS > 0 && r.best > 0 && r.peak > 0, r.key);
    assert.equal(r.sectors.length, 3, r.key);
    assert(Math.abs(r.sectors.reduce((sum, s) => sum + s, 0) - r.best) < 1e-9, r.key);
    assert.equal(r.status, 'pass', r.key);
    assert.equal(r.valid, laps, r.key);
    assert.equal(r.maxAir + r.telemetry.missing + r.limits.speed + r.limits.vertical, 0, r.key);
    runs.set(r.key, r);
  }
  assert.equal(runs.size, count);
  return runs;
}
const sweep = archive('control-laps');
const initial = validRuns(sweep.before, 432, 1, 71, 1);
const revised = validRuns(sweep.after, 432, 2, 71, 1);
const sustained = validRuns(sweep.five, 144, 2, 14729, 5);
for (const [key, a] of initial) {
  const b = revised.get(key);
  assert(b, key);
  compare(a, b);
  assert.equal(b.revision, sweep.runner);
  assert.equal(a.startS, b.startS);
  assert(b.best <= a.best * 1.01 && b.peak >= a.peak * 0.98, key);
  if (a.device === 'analog') {
    const five = sustained.get(key);
    assert(five, key);
    assert.equal(five.revision, b.revision);
    assert.equal(five.startS, b.startS);
    assert.equal(five.pack, b.pack);
  }
}

function inputFrames(name, hash) {
  const tape = gunzipSync(readFileSync(join(root, '1.25.0-inputs', name)));
  assert.equal(tape.length % 24, 0, name);
  assert.equal(createHash('sha256').update(tape).digest('hex'), hash, name);
  return tape.length / 24;
}

const cases = new Set();
for (const { records, input, inputSha256 } of archive('circuit-controllers').conditions) {
  const { gpu, gl } = records;
  const id = gpu.id + '-' + gpu.device;
  assert(Object.hasOwn(tracks, gpu.id) && ['pad', 'keyboard', 'mouse'].includes(gpu.device), id);
  assert.equal(gpu.backend, 'webgpu');
  assert.equal(gl.backend, 'webgl2');
  assert(!cases.has(id), id);
  cases.add(id);
  assert.equal(input, id + '.f64.gz');
  assert.equal(inputFrames(input, inputSha256), gpu.frames, input);
  for (const k of [
    'id',
    'car',
    'key',
    'device',
    'laps',
    'best',
    'splits',
    'ghostBytes',
    'frames',
    'period',
    'simulated',
  ])
    assert.deepEqual(gpu[k], gl[k], id + ' ' + k);
  for (const r of [gpu, gl]) {
    assert(r.calls > 0 && r.calls <= 100 && r.ghostBytes > 0, id);
    assert.deepEqual(r.laps, [r.best], id);
    assert.deepEqual(r.errors, []);
  }
  if (gpu.device !== 'pad') {
    const ref = revised.get([gpu.id, gpu.car, 'Sport', 0, gpu.device].join('-'));
    assert.equal(gpu.best, ref.best, id);
    assert.deepEqual(gpu.splits, ref.sectors, id);
  }
}
assert.equal(cases.size, 9);
// Samples are held for exactly 12 physics ticks at every simulated display
// rate. The stored lap includes the whole distance trace as well as splits.
const refresh = new Set();
for (const { runs, input, inputSha256 } of archive('circuit-refresh').groups) {
  const ref = runs[0];
  assert(Object.hasOwn(tracks, ref.id) && ref.device === 'pad');
  assert.equal(input, ref.id + '-refresh.f64.gz');
  const frames = inputFrames(input, inputSha256);
  assert.equal(runs.length, 8, input);
  for (const r of runs) {
    const id = [r.id, r.backend, r.hz].join('-');
    assert(!refresh.has(id), id);
    refresh.add(id);
    assert(['webgpu', 'webgl2'].includes(r.backend) && [20, 30, 60, 120].includes(r.hz), id);
    assert.equal(r.inputHz, 10);
    assert.equal(r.frames / r.hz, frames / r.inputHz, id);
    assert.equal(r.simulated, r.frames / r.hz, id);
    assert(r.calls > 0 && r.calls <= 100 && r.ghostBytes > 0 && r.best > 0, id);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.laps, [r.best], id);
    assert.match(r.lapSha256, /^[a-f0-9]{64}$/);
    assert.match(r.ghostSha256, /^[a-f0-9]{64}$/);
    for (const key of [
      'id',
      'key',
      'device',
      'car',
      'best',
      'splits',
      'ghostBytes',
      'lapSha256',
      'ghostSha256',
    ])
      assert.deepEqual(r[key], ref[key], id + ' ' + key);
  }
}
assert.equal(refresh.size, 24);
console.log(
  revised.size,
  'lap pairs,',
  sustained.size,
  'five-lap runs,',
  cases.size,
  'browser inputs,',
  refresh.size,
  'refresh-rate comparisons',
);
