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
const stages = ['north-day', 'north-night', 'south-day', 'south-night'];
function crossings(path) {
  const all = [];
  for (const b of backends)
    for (const scene of stages) {
      const r = read(path, scene + '-' + b + '.portal.json');
      for (const row of r.rows) row.image = file(path, row.key + '.png');
      all.push(r);
    }
  return all;
}
function collect() {
  const fixed = join(dir, 'fixed');
  const approach = control.approach.map(([, , ref]) => {
    const r = read(dir, 'aim', ref.key + '.json');
    for (const [i, row] of r.rows.entries())
      assert.equal(file(dir, 'aim', r.key + '-' + ref.rows[i].mark + '.png'), row.image);
    return r;
  });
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
        ? [guide, dir].map((path) => {
            const r = read(path, 'depth', ref.key + '.json');
            for (const [i, row] of r.rows.entries())
              assert.equal(file(path, 'depth', r.key + '-' + ref.rows[i].mark + '.png'), row.image);
            return r;
          })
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
function verifyCrossings([a, b], previous, current) {
  let count = 0,
    area = Infinity,
    contrast = Infinity;
  assert.equal(a.length, 8);
  assert.equal(b.length, 8);
  for (const [i, x] of a.entries()) {
    const y = b[i];
    assert.equal(x.stamp, previous.revision);
    assert.equal(y.stamp, current.revision);
    assert.equal(y.chrome, browser);
    assert.equal(x.chrome, browser);
    assert.equal(x.id, y.id);
    assert.equal(x.pack, y.pack);
    assert.equal(y.rows.length, y.id.startsWith('north') ? 7 : 12);
    assert.equal(x.rows.length, y.rows.length);
    for (const [j, row] of y.rows.entries()) {
      const old = x.rows[j];
      assert.equal(old.key, row.key);
      assert.deepEqual(old.state, row.state);
      const p = old.light,
        q = row.light;
      for (const light of [p, q])
        assert(
          light.noise <= 1 &&
            light.road > 8 &&
            light.guide > 20 &&
            light.black < 0.05 &&
            light.clipped < 0.02 &&
            light.contrast > 5,
        );
      assert(q.contrast + 1 >= p.contrast * 0.9 && q.guide >= p.guide * 0.9, row.key);
      contrast = Math.min(contrast, q.contrast / p.contrast);
      area = Math.min(area, q.guide / p.guide);
      count++;
    }
  }
  assert.equal(count, 76);
  console.log('portals', count, contrast.toFixed(4), area.toFixed(4));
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
  verifyCrossings(report.crossings[i], previous.build, build);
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
assert.equal(approach.length, 8);
for (const [n, current] of approach.entries()) {
  const [, , a] = control.approach[n];
  for (const k of ['key', 'chrome', 'start', 's', 'pack']) assert.deepEqual(a[k], current[k]);
  assert.deepEqual(current.build, build);
  assert.equal(current.rows.length, a.rows.length);
  for (const [i, r] of current.rows.entries()) {
    const old = a.rows[i];
    for (const k of ['state', 'slot', 'metres']) assert.deepEqual(r[k], old[k]);
    if (a.key.startsWith('north')) {
      assert(r.shown.affected > 0);
      assert.equal(r.shown.affected, r.max.affected);
      assert.equal(r.shown.area, r.max.area);
      if (old.shown.area >= 10) assert(r.shown.area >= 10);
    } else {
      // The background colour changes the count of partially
      // covered edge pixels after ACES. Keep the screen check and
      // require identical sample masks in a separate linear pass.
      if (old.shown.area >= 10) assert(r.shown.area >= 10);
      const [left, right] = report.linear[n];
      assert.deepEqual(left.build, camera.build);
      assert.deepEqual(right.build, build);
      for (const d of [left, right]) {
        assert.equal(d.chrome, browser);
        assert.equal(d.key, current.key);
        assert.deepEqual(d.rows[i].state, r.state);
        assert.equal(d.rows[i].metres, r.metres);
        assert(d.rows[i].shown.subsamples <= d.rows[i].max.subsamples);
      }
      for (const k of ['shown', 'max']) {
        assert.match(left.rows[i][k].sha, /^[0-9a-f]{64}$/);
        assert.deepEqual(left.rows[i][k], right.rows[i][k], current.key + ' ' + r.metres + ' ' + k);
      }
    }
  }
  const onset = (rows) => rows.find((r) => r.shown.area >= 10).metres;
  assert(onset(current.rows) >= onset(a.rows));
  console.log(current.key, onset(current.rows).toFixed(2));
}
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
