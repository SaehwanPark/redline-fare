import {
  crossings,
  verifyCrossings,
  verifyApproaches,
  approachView,
} from './art-light-passages.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { backends, checkViews, file, read, views } from './art-camera-views.mjs';
import { compareMasks } from './art-shops.mjs';
import { legible } from './art-light.mjs';

const [version, base, guide, dir] = process.argv.slice(2);
assert(/^\d+\.\d+\.\d+$/.test(version));
const unpack = (...f) => JSON.parse(gunzipSync(readFileSync(join(...f))));
const prefix = 'docs/metrics/' + version + '-';
const archive = prefix + 'integrated.json.gz';
const control = unpack(prefix + 'camera.json.gz');
function collect() {
  const fixed = join(dir, 'fixed');
  const approach = control.approach.map(([, , ref]) => approachView(dir, 'aim', ref));
  const wall = read(dir, 'wall', 'wall.json');
  for (const take of wall.sessions)
    for (const img of take.images)
      assert.equal(file(dir, 'wall', take.name + '-' + img.tick + '.png'), img.sha);
  return {
    fixed: views(fixed),
    live: views(dir),
    hood: views(join(dir, 'hood'), true),
    reduced: views(join(dir, 'reduced')),
    quiet: views(join(dir, 'reduced-hood'), true),
    gate: [read(fixed, 'preflight.json'), read(dir, 'preflight.json')],
    wall,
    approach,
    linear: control.approach.map(([, , ref]) =>
      ref.key.startsWith('gp-')
        ? [guide, dir].map((path) => approachView(path, 'depth', ref))
        : null,
    ),
    axes: read(dir, 'axes', 'camera', 'summary.json'),
    masks: [unpack(fixed, 'shops.json.gz'), unpack(dir, 'shops.json.gz')],
    light: unpack(dir, 'light.json.gz'),
    crossings: [
      [crossings(base), crossings(fixed)],
      [crossings(guide), crossings(dir)],
    ],
    stops: [fixed, dir].map((path) =>
      backends.map((b) => read(path, 'old-city-' + b + '.boarding.json')),
    ),
  };
}
const report = dir ? collect() : unpack(archive);
const { live, fixed, hood, reduced, quiet, gate, masks, wall, approach, light } = report;
const { build } = live;
assert.equal(build.version, version);
const browser = control.chase[0].results['broad-webgpu'].chrome;
assert.deepEqual(fixed.build, { ...build, cameraRevision: control.hood.build.cameraRevision });
const [stock] = control.chase,
  camera = control.chase.at(-1);
for (const [i, previous] of [stock, camera].entries()) {
  const view = i ? live : fixed;
  assert.equal(gate[i].length, 20);
  assert(
    gate[i].every(
      (g) => g.ok && g.b.range + 1 >= g.a.range * 0.9 && g.b.clipped <= g.a.clipped + 0.02,
    ),
  );
  assert.equal(masks[i].length, 8);
  for (const m of masks[i]) {
    assert.equal(m.input, view.results[m.name].input);
    assert.deepEqual(m.after, view.build);
    assert(compareMasks(m.a, m.b).ok);
  }
  verifyCrossings(report.crossings[i], previous.build, build, browser);
  assert.equal(report.stops[i].length, 2);
  for (const ride of report.stops[i]) {
    assert.deepEqual(
      ride.map((r) => r.state.phase),
      ['to_pickup', 'to_pickup', 'to_pickup', 'pickup_stop', 'to_dropoff'],
    );
    for (const { state: s, light: l } of ride) {
      assert(s.calls <= 100 && s.collisions === 0 && Math.abs(s.displayed - s.speed) < 3.51);
      if (s.phase !== 'to_pickup') assert.equal(s.displayed, Math.round(s.speed));
      if (s.phase === 'to_dropoff') assert(!l.human);
      else assert(l.human.changed > 0);
    }
  }
}
for (const [label, before, current, reduce] of [
  ['fixed', stock, fixed, false],
  ['combined', camera, live, false],
  ['hood', control.crestHood, hood, false],
  ['reduced', control.reduced, reduced, true],
  ['reduced hood', control.quietHood, quiet, true],
]) {
  if (current !== fixed) assert.deepEqual(current.build, build);
  checkViews(label, before, current, reduce);
  for (const [key, row] of Object.entries(current.results)) {
    assert.deepEqual(row.camera, before.results[key].camera);
    assert.deepEqual(row.frames, before.results[key].frames);
  }
}
assert.equal(light.pairs.length, 12);
let samples = 0;
for (const { name, before, after, baseline, candidate, state } of light.pairs) {
  assert.deepEqual(before, stock.build);
  assert.deepEqual(after, fixed.build);
  assert.deepEqual(state.camera, fixed.results[name].camera);
  for (const [k, v] of Object.entries(baseline)) {
    assert(legible(v, candidate[k]), name + ' ' + k);
    samples++;
  }
}
assert.equal(samples, 24);
verifyApproaches(
  control.approach.map(([, , ref]) => ref),
  approach,
  report.linear,
  camera.build,
  build,
  browser,
);
assert.deepEqual(report.axes, control.axes[1]);
assert.equal(wall.chrome, browser);
assert.deepEqual(wall.build, build);
assert.equal(wall.sessions.length, 6);
for (const [i, take] of wall.sessions.entries()) {
  const old = control.impact.sessions[i];
  assert.equal(old.name, take.name);
  assert.equal(take.rows.length, 298);
  for (const [j, { calls, ...row }] of take.rows.entries()) {
    assert(calls > 0 && calls <= 100);
    assert.deepEqual({ ...row, calls: old.rows[j].calls }, old.rows[j]);
  }
}
if (dir) writeFileSync(archive, gzipSync(JSON.stringify(report), { level: 9 }));
