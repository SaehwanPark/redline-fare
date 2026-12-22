import assert from 'node:assert/strict';
import { AlwaysDepth } from 'three';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { delta, stable } from './art-zip-replay.mjs';
import { frame } from './art-sheets.mjs';
import { backends, file, read, sha } from './art-camera-views.mjs';

const [version, dir] = process.argv.slice(2);
assert(/^\d+\.\d+\.\d+$/.test(version));
const viewsOnly = process.argv.includes('--views');
assert(!viewsOnly || dir);
const out = 'docs/metrics/' + version + '-drs.json.gz';
const scenes = ['broad', 'merge', 'parkway', 'old-city', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6'];
function capture(key, scale) {
  const root = join(dir, 'check', 'drs-1');
  const name = key + (scale === 1 ? '' : '-80');
  const data = read(root, name + '.drs.json');
  const { build, state } = read(root, name + '.trace.json');
  assert.deepEqual(build, read(dir, key + '.trace.json').build);
  assert.equal(state.scenario.scale, scale);
  state.scenario.scale = 1;
  assert.deepEqual(state, read(dir, key + '.trace.json').state, key);
  assert.equal(sha(gunzipSync(readFileSync(join(root, name + '.f64.gz')))), state.input);
  assert.equal(file(root, name + '.sight.json'), file(dir, key + '.sight.json'));
  assert.equal(data.digest, file(root, name + '-hud.png'));
  const { result } = read(root, name + '.json');
  const { lights, baseline, repeat, map, partialAlpha } = read(root, name + '.lights.json');
  assert.equal(result.backend, state.scenario.backend);
  assert.equal(result.tick, state.vehicle.tick);
  assert.equal(result.scale, scale);
  const imageFile = join(root, name + '.png');
  const nativeFile = join(dir, key + '.png');
  const image = file(imageFile);
  const native = file(nativeFile);
  const difference =
    scale === 1 && image !== native
      ? delta(frame(imageFile, 'null'), frame(nativeFile, 'null'))
      : undefined;
  return {
    ...data,
    build,
    browser: state.chrome,
    image,
    native,
    difference,
    lights,
    baseline,
    map,
    partialAlpha,
    repeat,
    signature: sha(JSON.stringify(state)),
    sight: file(root, name + '.sight.json'),
    tick: result.tick,
    calls: result.peakCalls ?? result.calls,
  };
}
function cityHud(key, scale, dpr) {
  const root = join(dir, 'check', 'drs-' + dpr);
  const name = key + (scale === 1 ? '' : '-80');
  const data = read(root, name + '.json');
  assert.equal(data.result.scale, scale);
  assert.equal(data.dpr, dpr);
  return {
    backend: data.result.backend,
    tick: data.result.tick,
    chrome: data.chrome,
    images: ['speed', 'nav-banner', 'minimap'].map((k) => file(root, name + '-hud-' + k + '.png')),
  };
}
function collect() {
  const rows = [];
  for (const backend of backends)
    for (const scene of scenes) {
      const key = scene + '-' + backend;
      rows.push({
        key,
        frames: [1, 0.8].map((scale) => capture(key, scale)),
        city: scene.startsWith('S')
          ? []
          : [1, 2].map((dpr) => [1, 0.8].map((scale) => cityHud(key, scale, dpr))),
      });
    }
  return {
    rows,
    pressure: viewsOnly
      ? []
      : ['default', 'webgl2'].map((k) => ({
          summary: read(dir, 'pressure', k + '.json'),
          csv: readFileSync(join(dir, 'pressure', k + '.csv'), 'utf8'),
        })),
  };
}

function compareArea(a, b, road) {
  const ratio = b.area / (a.area * 0.64);
  assert(a.area > 0 && ratio >= (road ? 0.99 : 0.9));
  assert.equal(a.tiles.length, 3600);
  assert.equal(b.tiles.length, 3600);
  let checked = 0;
  for (const [i, n] of a.tiles.entries()) {
    assert(n >= 0 && n <= 65535 && b.tiles[i] >= 0 && b.tiles[i] <= 65535);
    if (n >= 65535 * (road ? 0.7 : 8 / 256)) {
      assert(b.tiles[i] >= 65535 * (road ? 0.5 : 1 / 256), 'lost cell ' + i);
      checked++;
    }
  }
  assert(checked > 0);
  for (const [mask, scale] of [
    [a, 1],
    [b, 0.8],
  ]) {
    const sum = (mask.tiles.reduce((u, v) => u + v, 0) * 256) / 65535;
    assert(Math.abs(sum - mask.area / (scale * scale)) < 8);
  }
  return { checked, ratio };
}

function exercise({ summary: s, csv }, build, browser, backend) {
  assert.equal(s.revision, build.revision);
  assert.equal(s.browser, browser);
  assert.equal(s.backend.toLowerCase().endsWith(backend), true);
  assert(s.exercise && s.elapsedSec >= 179.9 && !s.errors.length);
  const [header, ...lines] = csv.trim().split('\n');
  assert.equal(header, s.fields.join(','));
  const rows = lines.map((line) => line.split(',').map(Number));
  assert.equal(rows.length, s.frames);
  const scale = s.fields.indexOf('drs'),
    time = s.fields.indexOf('frameMs');
  assert(time >= 0 && scale >= 0);
  const floor = rows
    .filter((r) => Math.round(100 * r[scale]) === 80)
    .map((r) => r[time])
    .sort((a, b) => a - b);
  assert.equal(floor.length, s.floorFrames);
  assert.equal(floor[Math.ceil(0.95 * floor.length) - 1], s.floorP95Ms);
  assert.equal(floor[Math.ceil(0.99 * floor.length) - 1], s.floorP99Ms);
  assert(floor.length >= 7000 && s.floorP95Ms <= 17 && s.floorP99Ms <= 33.4 && s.peakCalls <= 100);
  assert.deepEqual(
    s.sizes.map((r) => r.scale),
    [100, 95, 90, 85, 80, 85, 90, 95, 100],
  );
  for (const r of s.sizes) {
    assert.equal(r.width, (1280 * r.dpr * r.scale) / 100);
    assert.equal(r.height, (720 * r.dpr * r.scale) / 100);
    assert.deepEqual([r.cssWidth, r.cssHeight, r.hudWidth, r.hudHeight], [1280, 720, 1280, 720]);
    assert.equal(r.speedFont, s.sizes[0].speedFont);
    assert(r.mapBox > 0 && r.mapWidth === r.mapHeight && r.mapWidth === r.mapBox * r.dpr);
  }
  console.log(backend, s.floorFrames, s.floorP95Ms, s.floorP99Ms, s.peakCalls);
}
const report = dir ? collect() : JSON.parse(gunzipSync(readFileSync(out)));
const { rows, pressure } = report;
const { build, browser } = rows[0].frames[0];
assert.equal(build.version, version);
if (!dir) {
  const release = JSON.parse(gunzipSync(readFileSync('docs/metrics/' + version + '-art.json.gz')));
  assert.deepEqual(build, release.build);
}
assert.equal(rows.length, 20);
assert.deepEqual(
  rows.map((r) => r.key),
  backends.flatMap((b) => scenes.map((k) => k + '-' + b)),
);
let roadCount = 0,
  guideCount = 0;
for (const {
  key,
  frames: [a, b],
  city,
} of rows) {
  for (const [v, scale] of [
    [a, 1],
    [b, 0.8],
  ]) {
    assert.deepEqual(v.build, build);
    assert.equal(v.browser, browser);
    assert.equal(v.width, 1280 * scale);
    assert.equal(v.height, 720 * scale);
    assert.equal(v.boxes.length, 4);
    assert(v.calls > 0 && v.calls <= 100 && v.baseline.calls <= 100);
    if (!key.startsWith('S') && (['1.37.0', '1.38.0', '1.39.0'].includes(version) || v.street))
      assert.deepEqual(
        v.street,
        ['asphalt', 'setts', 'rails'].map((name, index) => ({
          name: 'street ' + name,
          order: -26 + index,
          depth: AlwaysDepth,
        })),
        key + ' street mask',
      );
    assert.equal(v.partialAlpha, 0);
    assert.equal(v.repeat.changed, 0);
    assert.deepEqual(v.map, [2048, 2048]);
  }
  assert.equal(a.native, b.native);
  if (a.image !== a.native) assert(a.difference && stable(a.difference), key + ' native repeat');
  for (const k of ['signature', 'sight', 'boxes', 'digest', 'lights', 'baseline', 'tick', 'calls'])
    assert.deepEqual(a[k], b[k], key + ' ' + k);
  assert.equal(city.length, key.startsWith('S') ? 0 : 2);
  for (const [left, right] of city) {
    assert.deepEqual(left, right);
    assert.equal(left.tick, a.tick);
    assert.equal(left.chrome, browser);
    assert.equal(left.images.length, 3);
  }
  const road = compareArea(a.road, b.road, true),
    guide = compareArea(a.guide, b.guide, false);
  roadCount += road.checked;
  guideCount += guide.checked;
  console.log(
    key,
    road.checked,
    guide.checked,
    road.ratio.toFixed(5),
    guide.ratio.toFixed(5),
    a.image === a.native ? 'same' : 'repeat',
  );
}
console.log({ roadCount, guideCount });
if (viewsOnly) {
  console.log('Views only. No pressure test or archive.');
} else {
  assert.equal(pressure.length, 2);
  for (const [i, backend] of backends.entries()) exercise(pressure[i], build, browser, backend);
  if (dir) writeFileSync(out, gzipSync(JSON.stringify(report), { level: 9 }));
}
