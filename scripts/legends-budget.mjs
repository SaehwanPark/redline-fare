import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { gunzipSync } from 'node:zlib';
import { file as digest, read, sha } from './art-camera-views.mjs';
import { legends, backends, catalog, served, evidence } from './legends-proof.mjs';
import { rates } from './legends-rates.mjs';

// Compact lossless copies of the seven channels used to grade each frame.
// The full eleven-channel file stays with the capture and has its own hash.
const fields = {
  tick: Uint16Array,
  ms: Float64Array,
  calls: Uint8Array,
  native: Uint8Array,
  ghost: Uint8Array,
  level: Float32Array,
  scale: Float64Array,
};
function pack(file) {
  const r = read(file + '.json');
  const bytes = gunzipSync(readFileSync(file + '.f64.gz'));
  const data = new Float64Array(Uint8Array.from(bytes).buffer);
  assert.equal(data.length % r.columns.length, 0);
  const raw = {};
  for (const [k, Type] of Object.entries(fields)) {
    const i = r.columns.indexOf(k);
    assert(i >= 0);
    const values = data.filter((_, j) => j % r.columns.length === i);
    const packed = Type.from(values);
    assert(values.every((v, j) => Number.isFinite(v) && v === packed[j]));
    raw[k] = Buffer.from(packed.buffer).toString('base64');
  }
  return { ...r, png: digest(file + '.png'), sha256: sha(bytes), raw };
}

function unpack(row) {
  const out = {};
  for (const [k, Type] of Object.entries(fields)) {
    const bytes = Uint8Array.from(Buffer.from(row.raw[k], 'base64'));
    out[k] = new Type(bytes.buffer);
    assert.equal(out[k].length, out.tick.length);
    assert(out[k].every(Number.isFinite));
  }
  return out;
}
function grade(data, stats, seconds, city) {
  let elapsed = 0,
    n = 0;
  while (elapsed < seconds * 1000 && n < data.ms.length) elapsed += data.ms[n++];
  assert(elapsed >= seconds * 1000);
  assert.equal(stats.seconds, elapsed / 1000);
  assert.equal(stats.frames, n);
  const samples = (k) => data[k].subarray(0, n);
  const ordered = samples('ms').slice().sort();
  assert(ordered[0] > 0);
  const pick = (f) => +ordered[Math.ceil(f * n) - 1].toFixed(4);
  for (const [k, f] of [
    ['p50', 0.5],
    ['p95', 0.95],
    ['p99', 0.99],
    ['worst', 1],
  ])
    assert.equal(stats[k], pick(f));
  assert.equal(stats.slow, ordered.filter((m) => m > 33.4).length);
  for (const [k, col] of [
    ['statsPeak', 'calls'],
    ['nativePeak', 'native'],
  ]) {
    assert.equal(stats[k], Math.max(...samples(col)));
    assert(Math.min(...samples(col)) > 0);
  }
  assert.equal(stats.calls, Math.max(stats.statsPeak, stats.nativePeak));
  assert.equal(stats.minScale, Math.min(...samples('scale')));
  assert.equal(stats.maxScale, Math.max(...samples('scale')));
  assert.equal(stats.soundPeak, Math.max(...samples('level')));
  assert.equal(stats.audible, samples('level').filter((v) => v > 1e-5).length);
  assert.equal(stats.ghostFrames, samples('ghost').filter(Boolean).length);
  assert(stats.p95 <= 17 && stats.p99 <= 33.4 && stats.calls <= 100);
  assert(stats.audible >= 0.95 * n);
  assert(city || stats.ghostFrames > 0);
}

const cases = [];
for (const car of ['city', ...legends])
  for (const stage of car === 'city'
    ? ['evening_rush', 'midday', 'late_night']
    : ['midday', 'late_night'])
    for (const height of [900, 1080])
      for (const backend of backends) cases.push({ car, stage, height, backend });
assert.equal(cases.length, 52);
const name = ({ car, stage, height, backend }) => [car, stage, height, backend].join('-');
function check(rows, expected = cases) {
  assert.equal(rows.length, expected.length);
  const tapes = new Map();
  for (const [i, r] of rows.entries()) {
    const { car, stage, height, backend, result, first, all } = r;
    assert.deepEqual({ car, stage, height, backend }, expected[i]);
    const city = car === 'city';
    served(r, city ? [] : ['circuits/north.json', 'circuits/ghosts/north-' + car + '.bin']);
    assert.equal(r.width, height === 900 ? 1440 : 1920);
    assert.equal(r.seed, city ? 20261219 : 731);
    assert(!r.quick && r.pass);
    assert.match(r.png, /^[a-f0-9]{64}$/);
    assert.equal(result.stage, stage);
    assert.equal(result.backend, backend === 'webgpu' ? 'WebGPU' : 'WebGPU→WebGL2');
    assert.equal(result.revisions, 0);
    const key = city ? stage : car;
    if (!tapes.has(key)) tapes.set(key, r.digest);
    assert.equal(tapes.get(key), r.digest);
    const raw = unpack(r);
    assert(raw.scale.every((s) => s > 0 && s <= 1));
    assert(raw.ghost.every((g) => g === 0 || g === 1));
    assert.equal(result.visible, raw.ghost.filter(Boolean).length);
    assert(Math.abs(result.elapsed - raw.ms.reduce((a, b) => a + b, 0)) < 0.00001);
    assert(raw.tick.every((t, j) => !j || t > raw.tick[j - 1]));
    assert.equal(raw.tick.at(-1), result.checked);
    assert(result.checked >= r.warmup + 120 * (city ? 210 : 180));
    if (city) {
      assert(result.trips > 0 && result.crossings > 0);
      assert.equal(
        result.settlement,
        { evening_rush: 24638, midday: 20841, late_night: 22673 }[stage],
      );
    } else assert.equal(result.ghostTime, catalog['north:1:4:legends:' + car + ':1'].time);
    grade(raw, first, 180, city);
    grade(raw, all, city ? 210 : 180, city);
  }
  for (const car of ['city', ...legends]) {
    const selected = rows.filter((r) => r.car === car);
    if (!selected.length) continue;
    const peaks = selected.flatMap((r) => [r.first, r.all]);
    const max = (k) => Math.max(...peaks.map((v) => v[k]));
    console.log(
      car,
      selected.length,
      max('p95'),
      max('p99'),
      max('calls'),
      max('worst'),
      selected.reduce((sum, r) => sum + r.all.frames, 0),
    );
  }
}
const capture = (dir, c) => pack(join(dir, 'budget', name(c)));
if (argv[3] === '--progress') {
  const done = cases.filter((c) => existsSync(join(argv[2], 'budget', name(c) + '.json')));
  console.log('Progress only', done.length, '/', cases.length);
  check(
    done.map((c) => capture(argv[2], c)),
    done,
  );
} else {
  const rows = evidence(argv[2], 'budget', (dir) => cases.map((c) => capture(dir, c)), check);
  rates(rows);
}
