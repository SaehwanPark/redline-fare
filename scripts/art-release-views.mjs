// Reconcile production screenshots with the original fixed-camera scenes,
// the later physics/camera baseline and the final live view, independently.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { copyFileSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { file, read, sha } from './art-camera-views.mjs';
import { frame, contactSheet } from './art-sheets.mjs';
import { regions, sightCheck } from './art-sight.mjs';
import { baselineZip, keys, readZip, verifyZip, delta } from './art-zip-replay.mjs';
import { brakeControls } from './art-brake-controls.mjs';
import { riverTransition } from './river-transition.mjs';

const [version, before, after] = process.argv.slice(2);
assert(['1.38.0', '1.39.0'].includes(version));
assert.equal(!!before, !!after);
const target = 'docs/images/art/' + version;
const archive = 'docs/metrics/' + version + '-release-views.json.gz';
const unzip = (name) => JSON.parse(gunzipSync(readFileSync(name)));
const baseline = unzip('docs/metrics/1.26.0-art.json.gz').files;
const light = unzip('docs/metrics/1.30.0-art.json.gz').files;
const paired = brakeControls().files;
Object.assign(baseline, paired['1.26.0']);
Object.assign(light, paired['1.30.0']);
const originals = new Set(['S4-webgpu', 'old-city-webgpu']);

function readFixed(key) {
  const dir = join(after, 'fixed');
  const trace = read(dir, key + '.trace.json');
  const input = gunzipSync(readFileSync(join(dir, key + '.f64.gz')));
  assert.equal(sha(input), trace.state.input);
  return {
    trace,
    result: read(dir, key + '.json').result,
    sight: read(dir, key + '.sight.json'),
    png: file(dir, key + '.png'),
  };
}

// Preserve just the raw protected regions in the review data. Keep the
// coordinate system of the original frame for art:sight's percentile test.
function crop(rect, rgb) {
  const [x, y, w, h] = rect;
  const x0 = Math.floor((x * 8) / 3),
    x1 = Math.ceil(((x + w) * 8) / 3);
  const y0 = Math.floor((y * 8) / 3),
    y1 = Math.ceil(((y + h) * 8) / 3);
  const bytes = Buffer.alloc(1280 * 720 * 3);
  assert.equal(bytes.length, rgb.length);
  for (let j = y0; j < y1; j++) {
    const k = 3 * (1280 * j + x0);
    rgb.copy(bytes, k, k, 3 * (1280 * j + x1));
  }
  return gzipSync(bytes).toString('base64');
}
function sample(key) {
  const paths = [
    join(before, 'production-views'),
    join(after, 'fixed'),
    join(after, 'production-views'),
  ].map((dir) => join(dir, key + '.png'));
  const name = 'progression-' + key + '.jpg';
  const rect = regions[key.replace(/-web(gpu|gl2)$/, '')];
  const [a, b, c] = paths.map((p) => frame(p, 'null'));
  contactSheet(target, name, paths, 3, 480, 270, 'scale=480:270:flags=lanczos');
  if (originals.has(key)) copyFileSync(paths[2], join(target, key + '.png'));
  return {
    fixed: readFixed(key),
    regions: [a, b, c].map((rgb) => crop(rect, rgb)),
    sources: paths.map((p) => file(p)),
    sheet: file(target, name),
    material: delta(a, b),
    camera: delta(b, c),
    total: delta(a, c),
  };
}
function collect() {
  mkdirSync(target, { recursive: true });
  return {
    before: readZip(before),
    after: readZip(after),
    views: Object.fromEntries(keys.map((k) => [k, sample(k)])),
  };
}
// The historical tool only had the bounding box. Exclude the additional
// per-ray masks for this comparison and keep the original data separately.
function common(sight) {
  return JSON.stringify(sight, (key, v) =>
    key === 'blocked' || key === 'offscreen' ? undefined : v,
  );
}
function verifyScene(key, a, b, v) {
  const { fixed: f } = v;
  const start = baseline[key];
  const current = light[key];
  const old = a.trace.state;
  const live = b.trace.state;
  assert.equal(start.trace.build.zip, baselineZip);
  assert.equal(start.trace.state.physics, 2);
  assert.equal(current.trace.state.physics, 3);
  assert.equal(
    start.trace.state.chrome,
    key in paired['1.26.0'] ? '159.0.8154.113' : '159.0.8154.108',
  );
  assert.equal(old.chrome, live.chrome);
  assert.deepEqual(old, { ...start.trace.state, chrome: old.chrome }, key + ' baseline');
  assert.deepEqual(
    current.trace.state,
    { ...old, physics: 3, camera: current.trace.state.camera },
    key + ' physics',
  );
  assert.deepEqual(live, riverTransition(current.trace, b.trace), key + ' river');
  assert.deepEqual(
    f.trace,
    {
      ...b.trace,
      build: { ...b.trace.build, cameraRevision: 'b086436e2ea29a263c858c8a7395071c5d54b72e' },
      state: { ...live, camera: old.camera },
    },
    key + ' camera',
  );
  assert(f.result.calls <= 100 && f.result.calls > 0 && f.result.scale === 1);
  assert.equal(f.result.backend, a.result.backend);
  assert.equal(f.result.tick, b.result.tick);
  assert.equal(common(a.sight), common(start.sight), key + ' repeat');
  assert.equal(common(a.sight), common(f.sight), key + ' projection');
  assert.equal(common(b.sight), common(current.sight), key + ' guidance');
  assert.deepEqual(v.sources, [a.main.passes[0].png, f.png, b.main.passes[0].png]);
  if (originals.has(key)) assert.equal(v.sources[2], file(target, key + '.png'));
  assert.equal(v.sheet, file(target, 'progression-' + key + '.jpg'));
  const [oldRgb, fixedRgb, liveRgb] = v.regions.map((data) =>
    gunzipSync(Buffer.from(data, 'base64')),
  );
  const rect = regions[key.replace(/-web(gpu|gl2)$/, '')];
  const checks = [
    sightCheck(key, rect, a.sight, f.sight, oldRgb, fixedRgb),
    sightCheck(key, rect, a.sight, b.sight, oldRgb, liveRgb),
  ];
  for (const check of checks) assert(check.ok, key + ' ' + JSON.stringify(check));
  console.log(
    key,
    checks[0].frames,
    checks[0].covered,
    checks[1].covered,
    checks[0].a.range.toFixed(2),
    ...checks.map((c) => c.b.range.toFixed(2)),
    v.material.changed,
    v.camera.changed,
  );
}
const data = before ? collect() : unzip(archive);
assert.equal(data.before.manifest.zip, baselineZip);
verifyZip(data.before, '1.26.0');
verifyZip(data.after, version);
for (const k of keys) verifyScene(k, data.before.rows[k], data.after.rows[k], data.views[k]);
if (before) writeFileSync(archive, gzipSync(JSON.stringify(data)));
