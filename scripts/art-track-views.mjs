// The screen recordings in this file are still poses in a dev build.
// Full ZIP replays are independently exercised by the release checks.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { backends, read, file, sha } from './art-camera-views.mjs';
import { contactSheet } from './art-sheets.mjs';
import { packed, save } from './art-water-strikes.mjs';
import { transitions, movement } from './art-transitions.mjs';

const version = '1.35.0';
const name = 'docs/metrics/' + version + '-track-views.json.gz';
const folder = 'docs/images/art/' + version;
const [a, b] = process.argv.slice(2);
assert.equal(Boolean(a), Boolean(b));
const builds = ['1.34.0', version].map((v) => packed('docs/metrics/' + v + '-art.json.gz').build);
const ids = ['grid', 'stripe', 'brake', 'pines', 'timber'];
const main = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'];
const keys = backends.flatMap((gpu) => ids.map((id) => id + '-' + gpu));
function grab(dir, tag) {
  const base = join(dir, 'hood', tag);
  const { build, state } = read(base + '.trace.json');
  const { result, start } = read(base + '.json');
  const stable = read(base + '.hold.json');
  const tape = gunzipSync(readFileSync(base + '.f64.gz'));
  assert.equal(sha(tape), state.input);
  assert.equal(tape.length, state.vehicle.tick * 72);
  return { build, state, start, result, stable, png: file(base + '.png') };
}
function gallery(gpu) {
  function pair(dir, ids) {
    return ids.flatMap((id) => [a, b].map((p) => join(p, dir, id + '-' + gpu + '.png')));
  }
  const pictures = {};
  for (const [label, paths, filter] of [
    ['pavement', pair('hood', ids), 'scale=768:432:flags=lanczos'],
    ['approach', pair('', main), 'scale=768:432:flags=lanczos'],
  ]) {
    const target = label + '-' + gpu + '.jpg';
    contactSheet(folder, target, paths, 2, 768, 432, filter);
    pictures[target] = file(folder, target);
  }
  return pictures;
}
function collect() {
  mkdirSync(folder, { recursive: true });
  const build = builds[1],
    passages = {},
    masks = {};
  const sheets = {};
  for (const gpu of backends) {
    Object.assign(sheets, gallery(gpu));
    transitions(b, gpu, build, passages, masks);
  }
  return {
    sheets,
    scenes: keys.map((k) => [grab(a, k), grab(b, k)]),
    movement: { build, passages, masks },
    grid: read(b, 'seams.json'),
    pavement: read(b, 'pavement.json'),
    forest: read(b, 'forest.json'),
    rail: file(b, 'rail-surface.json.gz'),
  };
}
function verify(data) {
  const ref = packed('docs/metrics/1.28.0-landscape.json.gz');
  const source = packed('docs/metrics/1.32.0-streets.json.gz');
  assert.deepEqual(data.movement.build, builds[1]);
  movement(source.transitions[1], data.movement);
  for (const r of [data.grid, data.pavement, data.forest])
    assert.equal(r.revision, builds[1].revision);
  assert.equal(data.rail, ref.rails);
  assert.deepEqual(data.forest.results, ref.forest.results);
  assert.equal(data.pavement.results.length, 6);
  for (const [i, row] of data.pavement.results.entries()) {
    const old = ref.pavement.results[i];
    assert.equal(row.id, old.id);
    assert.equal(row.webgpu, old.webgpu);
    assert.equal(row.samples, old.samples);
    assert(!row.wrong && row.max <= 0.002 && !row.fixtures.count);
    assert.deepEqual(row.crossings, old.crossings);
  }
  assert.deepEqual(
    data.grid.records.map((r) => r.id),
    ['gp', 'north', 'south'],
  );
  let tests = 0,
    oldGap = 0,
    gap = 0,
    shift = 0,
    roots = 0,
    tall = 0;
  for (const { id, paint, verge } of data.grid.records) {
    const { rows } = paint;
    assert.equal(rows.length, id === 'gp' ? 192 : 80);
    assert.equal(new Set(rows.map((x) => x.i)).size, id === 'gp' ? 29 : 1);
    assert(rows.every((r) => r.points.length === 5));
    const points = rows.flatMap((r) => r.points);
    const peak = (i) => Math.max(...points.map((r) => r[i]));
    assert.equal(paint.previous, peak(0));
    assert.equal(paint.current, peak(1));
    assert.equal(paint.shift, peak(2));
    assert(paint.previous > 0.03 && paint.current <= 0.002);
    assert(verge.count > 0 && verge.road > 0 && verge.rail > 0 && verge.max <= 0.002);
    tests += points.length;
    oldGap = Math.max(oldGap, paint.previous);
    gap = Math.max(gap, paint.current);
    shift = Math.max(shift, paint.shift);
    roots += verge.count;
    tall = Math.max(tall, verge.height);
  }
  assert.equal(tests, 1760);
  let calls = 0,
    peak = 0,
    frames = 0;
  assert.equal(data.scenes.length, keys.length);
  for (const [i, pair] of data.scenes.entries()) {
    const [first, last] = pair;
    assert.deepEqual(first.state, last.state);
    assert.deepEqual(first.start, last.start);
    assert.notEqual(first.png, last.png);
    for (const [k, { build, state, result, stable, png }] of pair.entries()) {
      assert.deepEqual(build, builds[k]);
      assert.equal(
        keys[i],
        state.scenario.id + '-' + result.backend.toLowerCase().split('→').at(-1),
      );
      assert.equal(state.scenario.viewMode, 'hood');
      assert.equal(state.scenario.seed, 71);
      assert.equal(state.physics, 3);
      assert.equal(state.vehicle.tick, result.tick);
      assert.equal(state.vehicle.totalCollisions, 0);
      assert(result.calls > 0 && result.calls <= 100);
      assert.equal(stable.rows.length, 120);
      assert(stable.rows.every((r) => r.changed === 0));
      assert.match(png, /^[a-f0-9]{64}$/);
      calls = Math.max(calls, result.calls);
      peak = Math.max(peak, ...stable.rows.map((r) => r.peak));
      frames += stable.rows.length;
    }
  }
  assert.equal(Object.keys(data.sheets).length, 4);
  for (const [img, hash] of Object.entries(data.sheets)) assert.equal(file(folder, img), hash);
  console.log({ tests, oldGap, gap, shift, roots, tall, calls, peak, frames });
}
const data = a ? collect() : packed(name);
verify(data);
if (a) save(name, data);
