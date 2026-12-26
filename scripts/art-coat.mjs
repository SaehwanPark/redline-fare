import { archiveName } from './archive-path.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { read, backends, file, sha } from './art-camera-views.mjs';
import { save, packed } from './art-water-strikes.mjs';
import { collectHatch, verifyHatch } from './art-hatch.mjs';
import { contactSheet } from './art-sheets.mjs';
import { difference, localChanges, response } from './art-coat-materials.mjs';

const version = '1.36.0';
const archive = 'docs/metrics/' + version + '-coat.json.gz';
const [a, b, option] = process.argv.slice(2);
assert(!option || (option === '--preflight' && b));
const preflight = option === '--preflight';
const album = preflight ? join(b, 'inspection') : 'docs/images/art/' + version;
const scenes = ['broad', 'merge', 'parkway', 'old-city'];
const cars = [
  'ff_compact',
  'ff_exec',
  'fr_coupe',
  'fr_grand',
  'awd_hatch',
  'awd_rally',
  'rr_targa',
  'rr_classic',
];
assert.equal(!!a, !!b);
const readBuild = (v) => packed('docs/metrics/' + v + '-art.json.gz');
const before = readBuild('1.35.0');
function tentative() {
  const build = read(b, 'broad-webgpu.trace.json').build;
  assert.equal(build.version, version);
  assert.equal(file('artifacts', archiveName(version)), build.zip);
  const files = {};
  for (const gpu of backends)
    for (const scene of scenes) {
      const key = scene + '-' + gpu;
      const trace = read(b, key + '.trace.json');
      assert.deepEqual(trace.build, build);
      files[key] = { trace };
    }
  return { build, files, previous: before.build };
}
const after = preflight ? tentative() : readBuild(version);
const builds = [before.build, after.build];
assert.deepEqual(after.previous, builds[0]);
const ids = cars.flatMap((car) =>
  scenes.flatMap((scene) => backends.map((gpu) => ({ car, scene, gpu }))),
);
const base = (dir, car, key) => join(dir, 'lineup', car, key);
const keyOf = ({ scene, gpu }) => scene + '-' + gpu;
function grab(dir, car, key) {
  const stem = base(dir, car, key);
  const { build, state } = read(stem + '.trace.json');
  const { vehicle, errors, result } = read(stem + '.json');
  assert.deepEqual(errors, []);
  assert.equal(vehicle, car);
  const data = gunzipSync(readFileSync(stem + '.f64.gz'));
  assert.equal(sha(data), state.input);
  assert.equal(data.length, 72 * state.vehicle.tick);
  return { build, state, image: file(stem + '.png'), result, sight: file(stem + '.sight.json') };
}

function record() {
  const sheets = {};
  mkdirSync(album, { recursive: true });
  for (const gpu of backends) {
    const images = (id, car) => [a, b].map((d) => base(d, car, id + '-' + gpu) + '.png');
    for (const [id, paths, cols, w, h, filter] of [
      [
        'body',
        scenes.flatMap((scene) => images(scene, cars[0])),
        2,
        464,
        420,
        'crop=232:210:524:426,scale=464:420:flags=neighbor',
      ],
      [
        'fleet',
        cars.flatMap((car) => ['broad', 'old-city'].flatMap((scene) => images(scene, car))),
        4,
        320,
        246,
        'crop=320:246:480:398',
      ],
    ]) {
      const name = id + '-' + gpu + '.jpg';
      contactSheet(album, name, paths, cols, w, h, filter);
      sheets[name] = file(album, name);
    }
  }
  const line = ids.map(({ car, scene, gpu }) => {
    const key = scene + '-' + gpu;
    const views = [a, b].map((d) => grab(d, car, key));
    const samples = read(base(b, car, key) + '.reflections.json');
    const edits = difference(base(a, car, key) + '.png', base(b, car, key) + '.png', samples);
    return { views, samples, edits };
  });
  return { sheets, line, exposure: [a, b].map((dir) => collectHatch(join(dir, 'visibility'))) };
}

function matched(views, slot) {
  const { car, gpu, scene } = slot;
  const key = keyOf(slot);
  assert.deepEqual(
    views.map((r) => r.build),
    builds,
  );
  assert.deepEqual(views[0].state, views[1].state);
  assert.deepEqual(views[0].result, views[1].result);
  assert.equal(views[0].sight, views[1].sight);
  const { state, result } = views[0];
  assert.equal(state.vehicle.presetId, car);
  assert.equal(state.scenario.view.id, scene);
  assert.equal(state.scenario.seed, 20261219);
  assert.equal(state.scenario.scale, 1);
  assert.equal(state.parts, 'stock');
  assert.equal(state.physics, 3);
  assert.equal(state.vehicle.totalCollisions, 0);
  assert.equal(state.vehicle.tick, result.tick);
  assert.equal(state.scenario.backend, result.backend);
  assert(result.backend.toLowerCase().endsWith(gpu));
  assert(result.calls > 0 && result.peakCalls <= 100);
  assert.equal(result.impacts, 0);
  assert.deepEqual(state.viewport, { width: 1280, height: 720 });
  for (const row of views) assert(/^[a-f0-9]{64}$/.test(row.image));
  for (const hash of [state.input, state.trajectory, state.pack])
    assert(/^[a-f0-9]{64}$/.test(hash));
  if (car === cars[0])
    for (const run of [before, after]) assert.deepEqual(run.files[key].trace.state, state);
  return result.peakCalls;
}

function verify({ sheets, line, exposure }) {
  assert.equal(exposure.length, 2);
  for (const samples of exposure) verifyHatch(samples);
  assert.equal(Object.keys(sheets).length, 4);
  for (const [key, digest] of Object.entries(sheets)) assert.equal(file(album, key), digest);
  assert.equal(line.length, 64);
  const totals = {
    paint: 0,
    glass: 0,
    visible: 0,
    peak: 0,
    outside: 0,
    maxOutside: 0,
    calls: 0,
    lamps: 0,
    walls: 0,
    sky: 0,
  };
  const failures = [];
  for (const [i, r] of line.entries()) {
    const slot = ids[i],
      key = slot.car + ' ' + keyOf(slot);
    totals.calls = Math.max(totals.calls, matched(r.views, slot));
    assert.equal(r.samples.backend, r.views[1].result.backend);
    const s = response(r.samples),
      delta = localChanges(r.edits, r.samples);
    totals.peak = Math.max(totals.peak, s.peak);
    totals.maxOutside = Math.max(totals.maxOutside, delta.maxOutside);
    totals.outside += delta.outside;
    totals.paint += s.paint.pixels;
    totals.glass += s.glass.pixels;
    totals.visible += delta.visible;
    for (const [j, n] of ['lamps', 'walls', 'sky'].entries())
      totals[n] += s.glass.counts[j] + s.paint.counts[j];
    const warm = s.paint.counts[0] + s.glass.counts[0];
    console.log(
      key,
      s.paint.pixels,
      s.glass.pixels,
      ...s.paint.counts,
      ...s.glass.counts,
      s.peak,
      delta.visible,
      delta.outside,
      delta.maxOutside,
    );
    if (
      s.visible ||
      delta.outside ||
      !delta.glazing ||
      !delta.painted ||
      !s.paint.counts[2] ||
      !s.glass.counts[2] ||
      s.paint.washed * 10 >= s.paint.pixels ||
      s.glass.washed * 10 >= s.glass.pixels ||
      (slot.scene === 'broad' && warm > 0)
    )
      failures.push(key);
  }
  console.log(totals);
  assert(totals.lamps > 0 && totals.walls > 0 && totals.sky > 0);
  assert.deepEqual(failures, []);
}
const data = a ? record() : packed(archive);
verify(data);
if (a && !preflight) save(archive, data);
