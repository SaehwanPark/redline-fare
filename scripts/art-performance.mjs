import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));

// Recompute the distribution from the whole sequence. In particular, never
// judge the 180 s run from the rolling average displayed by the HUD.
function distribution(ms, calls) {
  assert(
    ms.length > 0 && ms.length === calls.length && ms.every((m) => m > 0 && Number.isFinite(m)),
  );
  assert(ms.reduce((a, b) => a + b, 0) >= 179900, 'incomplete frame sample');
  assert(
    calls.every((c) => Number.isInteger(c) && c > 0 && c <= 100),
    'draw call budget',
  );
  const sorted = ms.slice().sort((a, b) => a - b);
  const p = (q) => sorted[Math.ceil(q * ms.length) - 1];
  assert(p(0.95) <= 17 && p(0.99) <= 33.4, 'frame budget');
  return [p(0.5), p(0.95), p(0.99), p(1)];
}

function city({ summary: s, csv }, key, build) {
  assert.equal(s.backend.endsWith('WebGL2'), key === 'webgl2');
  assert.equal(s.stage, 'evening_rush');
  assert(s.browser && s.elapsedSec >= 179.9 && s.trips > 0 && !s.poseChanges && !s.errors.length);
  assert(!s.exercise && s.chunks > 0);
  if (build.version !== '1.26.0' || s.revision) assert.equal(s.revision, build.revision);
  const [head, ...body] = csv.trim().split('\n');
  assert.equal(head, s.fields.join(','));
  const rows = body.map((line) => line.split(',').map(Number));
  assert.equal(rows.length, s.frames);
  assert(rows.every((row) => row.length === s.fields.length && row.every(Number.isFinite)));
  const column = (key) => {
    assert(s.fields.includes(key));
    return rows.map((r) => r[s.fields.indexOf(key)]);
  };
  const calls = column('drawCalls');
  if (
    [
      '1.33.0',
      '1.33.1',
      '1.34.0',
      '1.34.1',
      '1.35.0',
      '1.35.1',
      '1.36.0',
      '1.36.1',
      '1.36.2',
      '1.37.0',
      '1.38.0',
      '1.39.0',
    ].includes(build.version) ||
    s.initial
  ) {
    assert.equal(s.firstSettlementTick, 24638);
    assert(s.elapsedSec >= 209.9);
    const end = column('tick').findIndex((t) => t >= (8 + 180) * 120) + 1;
    assert.equal(s.initial.frames, end);
    const [, p95, p99] = distribution(column('frameMs').slice(0, end), calls.slice(0, end));
    assert.deepEqual(s.initial, { frames: end, p95, p99 });
  }
  assert.deepEqual(distribution(column('frameMs'), calls), [
    s.p50Ms,
    s.p95Ms,
    s.p99Ms,
    s.worstFrame[1],
  ]);
  assert.equal(s.peakCalls, Math.max(...calls));
  assert.equal(s.peakTriangles, Math.max(...column('triangles')));
  assert.deepEqual(s.scales, [...new Set(column('drs').map((v) => Math.round(100 * v)))]);
  if (build.version !== '1.26.0' || s.fields.includes('heapMiB')) {
    assert(s.peakHeapMiB > 0);
    assert.equal(s.peakHeapMiB, Math.max(...column('heapMiB')));
  }
}

export function auditPerformance(build, budget, circuits) {
  for (const key of ['default', 'webgl2']) city(budget[key], key, build);
  assert.equal(budget.default.summary.browser, budget.webgl2.summary.browser);
  const pending = new Set();
  for (const width of [1440, 1920])
    for (const backend of ['gl', 'gpu'])
      for (const time of ['midday', 'late_night']) pending.add([width, backend, time].join('-'));
  let first;
  for (const runs of Object.values(circuits))
    for (const { summary: s, frames } of runs) {
      assert(s.seconds === 180 && frames.length === s.frames * 6 && frames.every(Number.isFinite));
      assert.equal(s.viewport.height, s.viewport.width === 1440 ? 900 : 1080);
      assert(pending.delete(s.viewport.width + '-' + s.name), 'duplicate or invalid condition');
      assert.equal(s.name.startsWith('gl-'), s.backend.endsWith('WebGL2'));
      assert.equal(s.chrome, budget.default.summary.browser);
      assert(s.cold > 0 && s.cold <= 20000000 && s.ghostBytes > 0 && s.peakMiB > 0);
      // The two archived 1.25.0 series predate this runner. Their only
      // intervening changes were the endurance report and two data files.
      const original =
        s.viewport.width === 1440
          ? 'b11eee1d2e8e6f643197e21b45442b1dcb2a0ca1'
          : 'd82f9172aed6b361a1c3b6cce51eba597af8b34a';
      if (build.version === '1.26.0' && s.revision !== build.revision)
        assert.equal(s.revision, original);
      else assert.equal(s.revision, build.revision);
      first ??= s;
      assert.deepEqual(s.end, first.end);
      assert.equal(s.ghostBytes, first.ghostBytes);
      const values = (k) => frames.filter((_, i) => i % 6 === k);
      const calls = values(1),
        scales = values(3);
      const times = distribution(values(0), calls);
      assert.deepEqual(
        times.map((v) => +v.toFixed(3)),
        [s.p50, s.p95, s.p99, s.max],
      );
      assert.equal(s.calls, Math.max(...calls));
      assert.equal(s.triangles, Math.max(...values(2)));
      assert.equal(s.peakMiB, Math.max(...values(5)));
      assert.deepEqual(s.scale, [Math.min(...scales), Math.max(...scales)]);
    }
  assert.equal(pending.size, 0, 'missing circuit budget');
}

export function checkBudgets(after, build, collect) {
  const budget = {};
  for (const key of ['default', 'webgl2']) {
    const file = join(after, 'budget', key);
    budget[key] = { summary: read(file + '.json'), csv: readFileSync(file + '.csv', 'utf8') };
  }
  const path = join(after, 'circuit-budget.json.gz');
  const circuits = collect ? {} : JSON.parse(gunzipSync(readFileSync(path)));
  if (collect)
    for (const width of [1440, 1920])
      circuits[width] = ['gpu', 'gl'].flatMap((backend) =>
        ['midday', 'late_night'].map((time) => {
          const name = backend + '-' + time;
          const data = read(join(after, String(width), name + '.json'));
          assert.equal(data.summary.name, name);
          assert.equal(data.summary.viewport.width, width);
          assert.equal(data.summary.revision, build.revision);
          return data;
        }),
      );
  auditPerformance(build, budget, circuits);
  if (collect) writeFileSync(path, gzipSync(JSON.stringify(circuits)));
}

const sample = Array(10800).fill(16.67);
const calls = sample.map(() => 70);
assert.throws(
  () =>
    distribution(
      sample.map((v, i) => (i < 600 ? 17.1 : v)),
      calls,
    ),
  /frame budget/,
);
assert.throws(
  () =>
    distribution(
      sample.map((v, i) => (i < 120 ? 35 : v)),
      calls,
    ),
  /frame budget/,
);
assert.throws(() => distribution(sample, calls.with(444, 101)), /draw call budget/);
