import { resetTransition } from './river-transition.mjs';
import { railTransition } from './rail-impact.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { checkBudgets } from './art-performance.mjs';
import { gunzipSync } from 'node:zlib';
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
function contact(r) {
  if (r.offset) assert(!r.hit && !r.count, 'false impact');
  else assert(r.hit && r.error !== null && r.error >= 0 && r.error <= 0.002, 'surface mismatch');
}
function visible(a, b) {
  assert.equal(a.name, b.name);
  assert.equal(a.distance, b.distance);
  assert(b.covered <= a.covered && b.covered + b.outside <= a.covered + a.outside, 'lost sight');
}
assert.throws(() => contact({ hit: {}, error: 0.01 }));
assert.throws(() => contact({ offset: 0.14, hit: {} }));
const clear = { name: 'stop', distance: 22, covered: 0, outside: 0 };
assert.throws(() => visible(clear, { ...clear, covered: 1 }));
const impacts = unzip(join(after, 'impacts.json.gz'));
assert.equal(impacts.length, 1056);
for (const row of impacts) contact(row);
const previousImpacts = unzip(join(before, 'impacts.json.gz'));
if (process.argv.includes('--rail-rebase')) {
  assert.equal(read(join(before, 'broad-webgpu.trace.json')).build.version, '1.27.0');
  assert.equal(build.version, '1.27.1');
  console.log(railTransition(previousImpacts, impacts));
} else if (process.argv.includes('--waterfront')) {
  assert.equal(read(join(before, 'broad-webgpu.trace.json')).build.version, '1.30.0');
  assert.equal(build.version, '1.31.0');
  console.log(resetTransition(previousImpacts, impacts));
} else assert.deepEqual(impacts, previousImpacts);
if (preflight)
  console.log('Contact and sight preflight only. Performance and packaging not assessed.');
else checkBudgets(after, build, process.argv.includes('--collect'));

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
