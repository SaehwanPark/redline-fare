import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const [before, after] = process.argv.slice(2);
assert(
  before && after,
  'Pass two directories with PNG, telemetry, sight, contact and budget reports',
);
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const unzip = (path) => JSON.parse(gunzipSync(readFileSync(path)));
const checks = [];
const preflight = process.argv.includes('--preflight');
assert(!(preflight && process.argv.includes('--collect')), 'Preflight does not validate cost');
const build = read(join(after, 'broad-webgpu.trace.json')).build;
function budget(p95, p99, calls) {
  assert(
    p95 > 0 && p95 <= 17 && p99 >= p95 && p99 <= 33.4 && calls > 0 && calls <= 100,
    'frame budget',
  );
}
function intervals(ms, calls) {
  ms.sort((a, b) => a - b);
  const p = (q) => ms[Math.ceil(q * ms.length) - 1];
  assert(ms[0] > 0 && ms.reduce((a, b) => a + b, 0) >= 179900);
  budget(p(0.95), p(0.99), Math.max(...calls));
}
function contact(r) {
  if (r.offset) assert(!r.hit && !r.count, 'false impact');
  else assert(r.hit && r.error !== null && r.error >= 0 && r.error <= 0.002, 'surface mismatch');
}
function visible(a, b) {
  assert.equal(a.name, b.name);
  assert.equal(a.distance, b.distance);
  assert(b.covered <= a.covered && b.covered + b.outside <= a.covered + a.outside, 'lost sight');
}
assert.throws(() => budget(17.1, 18, 78));
assert.throws(() => budget(16.7, 35, 78));
assert.throws(() => budget(16.7, 17, 101));
assert.throws(() => contact({ hit: {}, error: 0.01 }));
assert.throws(() => contact({ offset: 0.14, hit: {} }));
const clear = { name: 'stop', distance: 22, covered: 0, outside: 0 };
assert.throws(() => visible(clear, { ...clear, covered: 1 }));
const impacts = unzip(join(after, 'impacts.json.gz'));
assert.equal(impacts.length, 1056);
for (const row of impacts) contact(row);
assert.deepEqual(impacts, unzip(join(before, 'impacts.json.gz')));
function checkBudgets() {
  for (const b of ['default', 'webgl2']) {
    const r = read(join(after, 'budget', b + '.json'));
    assert.equal(r.backend.endsWith('WebGL2'), b === 'webgl2');
    if (r.revision) assert.equal(r.revision, build.revision);
    assert(r.elapsedSec >= 179.9 && r.trips > 0 && !r.poseChanges && !r.errors.length);
    budget(r.p95Ms, r.p99Ms, r.peakCalls);
    const rows = readFileSync(join(after, 'budget', b + '.csv'), 'utf8')
      .trim()
      .split('\n')
      .slice(1)
      .map((line) => line.split(',').map(Number));
    assert.equal(rows.length, r.frames);
    assert.equal(r.peakCalls, Math.max(...rows.map((row) => row[2])));
    assert.equal(r.peakTriangles, Math.max(...rows.map((row) => row[3])));
    if (r.fields.includes('heapMiB')) {
      assert(r.peakHeapMiB > 0);
      assert.equal(r.peakHeapMiB, Math.max(...rows.map((row) => row[r.fields.indexOf('heapMiB')])));
    }
    intervals(
      rows.map((row) => row[1]),
      rows.map((row) => row[2]),
    );
  }
  const path = join(after, 'circuit-budget.json.gz');
  if (process.argv.includes('--collect')) {
    const datasets = {};
    for (const width of [1440, 1920])
      datasets[width] = ['gpu', 'gl'].flatMap((backend) =>
        ['midday', 'late_night'].map((time) =>
          read(join(after, String(width), backend + '-' + time + '.json')),
        ),
      );
    writeFileSync(path, gzipSync(JSON.stringify(datasets)));
  }
  const circuits = unzip(path);
  const profiles = new Set();
  for (const runs of Object.values(circuits))
    for (const { summary: s, frames } of runs) {
      assert(s.seconds === 180 && frames.length === s.frames * 6);
      assert([1440, 1920].includes(s.viewport.width));
      if (process.argv.includes('--collect')) assert.equal(s.revision, build.revision);
      assert.equal(s.name.startsWith('gl-'), s.backend.endsWith('WebGL2'));
      assert(!profiles.has(s.viewport.width + '-' + s.name));
      profiles.add(s.viewport.width + '-' + s.name);
      budget(s.p95, s.p99, s.calls);
      intervals(
        frames.filter((_, i) => i % 6 === 0),
        frames.filter((_, i) => i % 6 === 1),
      );
    }
  for (const width of [1440, 1920])
    for (const backend of ['gl', 'gpu'])
      for (const time of ['midday', 'late_night'])
        assert(profiles.has(width + '-' + backend + '-' + time));
}
if (preflight)
  console.log('Contact and sight preflight only. Performance and packaging not assessed.');
else checkBudgets();

// Coordinates in the 480 px review image, mapped to native pixels. Use a
// trimmed range so that a single bright fleck cannot compensate for lost ink.
const regions = {
  broad: [230, 70, 20, 40],
  merge: [368, 133, 70, 30],
  parkway: [155, 124, 90, 25],
  'old-city': [257, 108, 20, 24],
  S1: [208, 93, 65, 16],
  S2: [66, 109, 19, 12],
  S3: [215, 100, 57, 36],
  S4: [261, 121, 57, 36],
  S5: [224, 111, 31, 21],
  S6: [229, 97, 31, 25],
};
function contrast(path, [x, y, w, h]) {
  const rgb = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', path, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'],
    { maxBuffer: 4000000 },
  );
  assert.equal(rgb.length, 1280 * 720 * 3);
  const l = [];
  for (let j = Math.floor((y * 8) / 3); j < ((y + h) * 8) / 3; j++)
    for (let i = Math.floor((x * 8) / 3); i < ((x + w) * 8) / 3; i++) {
      const k = 3 * (1280 * j + i);
      l.push((54 * rgb[k] + 183 * rgb[k + 1] + 19 * rgb[k + 2]) / 256);
    }
  l.sort((a, b) => a - b);
  return {
    range: l[Math.floor(l.length * 0.98)] - l[Math.floor(l.length * 0.02)],
    clipped: l.filter((v) => v >= 253).length / l.length,
  };
}
for (const backend of ['webgpu', 'webgl2'])
  for (const [scene, rect] of Object.entries(regions)) {
    const name = scene + '-' + backend;
    assert.deepEqual(read(join(after, name + '.trace.json')).build, build);
    const frames = read(join(after, name + '.sight.json'));
    const baseline = read(join(before, name + '.sight.json'));
    assert(frames.length > 0 && frames.length === baseline.length);
    const onset = {};
    let farthest = 0,
      covered = 0,
      visiblePoints = 0;
    for (const [i, f] of frames.entries()) {
      const a = baseline[i];
      assert(f.tick === a.tick && f.speed === a.speed && a.targets.length === f.targets.length);
      for (const [j, t] of f.targets.entries()) {
        visible(a.targets[j], t);
        covered += t.covered;
        visiblePoints += 15 - t.outside - t.covered;
        if (t.covered + t.outside === 0) {
          farthest = Math.max(farthest, t.distance);
          const key = t.name.startsWith('line-') ? 'line' : t.name;
          onset[key] ??= { tick: f.tick, distance: t.distance };
        }
      }
    }
    assert(visiblePoints > 0);
    const a = contrast(join(before, name + '.png'), rect),
      b = contrast(join(after, name + '.png'), rect);
    const ok = b.range + 1 >= a.range * 0.9 && b.clipped <= a.clipped + 0.02;
    console.log(name, Math.round(farthest), covered, a.range.toFixed(1), b.range.toFixed(1), ok);
    checks.push({ name, frames: frames.length, onset, farthest, covered, visiblePoints, a, b, ok });
  }
writeFileSync(
  join(after, preflight ? 'preflight.json' : 'gate.json'),
  JSON.stringify(checks, null, 2),
);
assert(
  checks.every((c) => c.ok),
  'contrast or clipping',
);
