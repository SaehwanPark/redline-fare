import { resetTransition } from './river-transition.mjs';
import { railTransition } from './rail-impact.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { checkBudgets } from './art-performance.mjs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { frame } from './art-sheets.mjs';
import { regions, visible, sightCheck } from './art-sight.mjs';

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

for (const backend of ['webgpu', 'webgl2'])
  for (const [scene, rect] of Object.entries(regions)) {
    const name = scene + '-' + backend;
    assert.deepEqual(read(join(after, name + '.trace.json')).build, build);
    const frames = read(join(after, name + '.sight.json'));
    const baseline = read(join(before, name + '.sight.json'));
    const check = sightCheck(
      name,
      rect,
      baseline,
      frames,
      frame(join(before, name + '.png'), 'null'),
      frame(join(after, name + '.png'), 'null'),
    );
    const { farthest, covered, a, b, ok } = check;
    console.log(name, Math.round(farthest), covered, a.range.toFixed(1), b.range.toFixed(1), ok);
    checks.push(check);
  }
writeFileSync(
  join(after, preflight ? 'preflight.json' : 'gate.json'),
  JSON.stringify(checks, null, 2),
);
assert(
  checks.every((c) => c.ok),
  'contrast or clipping',
);
