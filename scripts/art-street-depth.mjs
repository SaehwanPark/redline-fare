import assert from 'node:assert/strict';
import { read, backends } from './art-camera-views.mjs';
import { packed, save } from './art-water-strikes.mjs';

const [version, dir, flag] = process.argv.slice(2);
assert(/^\d+\.\d+\.\d+$/.test(version));
assert(!flag || (dir && flag === '--preflight'));
const path = 'docs/metrics/' + version + '-street-depth.json.gz';
const keys = backends.flatMap((g) =>
  ['broad', 'merge', 'parkway', 'old-city'].map((k) => k + '-' + g),
);
const names = ['ground', 'asphalt', 'setts', 'rails', 'lane', 'markings', 'pothole'];
const series = ['driver'];
for (const location of ['rail', 'setts', 'hole', 'spawn'])
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) series.push(location + '-' + i + '-' + j);
const data = dir
  ? keys.map((k) => ({
      key: k,
      build: read(dir, k + '.trace.json').build,
      ...read(dir, k + '.depth.json'),
    }))
  : packed(path);
const build = flag ? data[0].build : packed('docs/metrics/' + version + '-art.json.gz').build;
assert.equal(build.version, version);
assert.equal(data.length, keys.length);
const totals = Object.fromEntries(backends.map((g) => [g, names.map(() => 0)]));
let checked = 0,
  errors = 0;
for (const [i, r] of data.entries()) {
  const g = r.backend.endsWith('WebGL2') ? 'webgl2' : 'webgpu';
  assert.deepEqual(r.build, build);
  assert.equal(r.key, keys[i]);
  assert(r.key.endsWith(g));
  assert.deepEqual([r.w, r.h], [1280, 720]);
  assert.deepEqual(r.names, names);
  assert.deepEqual(
    r.rows.map((q) => q.key),
    r.key.startsWith('broad') ? series : ['driver'],
  );
  const order = r.order.slice().sort((a, b) => a[0] - b[0]);
  assert.deepEqual(
    order.map((a) => a[0]),
    names.map((_, j) => j),
  );
  for (const [j, [, priority, write, test, always]] of order.entries()) {
    assert(priority < -10 && write && test && always);
    if (j > 0) assert(order[j - 1][1] < priority);
  }
  for (const row of r.rows) {
    assert.equal(row.counts.length, names.length + 1);
    assert(row.counts.every((n) => Number.isSafeInteger(n) && n >= 0));
    assert.equal(
      row.counts.reduce((a, b) => a + b),
      r.w * r.h,
    );
    for (let k = 0; k < names.length; k++) totals[g][k] += row.counts[k + 1];
    assert(row.covered > 0 && row.covered === row.foreground);
    assert.equal(row.eye.length, 16);
    assert.equal(row.projection.length, 16);
    assert(Number.isSafeInteger(row.wrong) && row.wrong >= 0);
    errors += row.wrong;
    if (row.wrong) console.log(r.key, row.key, row.wrong, row.examples[0]);
    checked++;
  }
}
for (const counts of Object.values(totals)) assert(counts.every((x) => x > 0));
console.log({ names, totals, checked, errors });
assert.equal(errors, 0);
if (dir && !flag) save(path, data);
