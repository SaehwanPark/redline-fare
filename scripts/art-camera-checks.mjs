import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { backends, checkViews, file, read, views } from './art-camera-views.mjs';

const [version, ...paths] = process.argv.slice(2);
assert(/^\d+\.\d+\.\d+$/.test(version));
const output = 'docs/metrics/' + version + '-camera.json.gz';
const stages = ['control', 'distance', 'height', 'fov', 'yaw', 'mounts', 'crest'];
const [base, , , , , dir, crest] = paths;
const saved = paths.length === 0;
function collect() {
  assert.equal(paths.length, stages.length, 'Supply the camera builds in measurement order');
  const chase = paths.map((path, i) => {
    const x = views(path);
    assert.equal(file(path, 'sample.zip'), x.build.zip);
    if (i) {
      const gate = read(path, 'preflight.json');
      assert.equal(gate.length, 20);
      assert(gate.every((g) => g.ok));
      x.gate = gate;
    }
    return x;
  });
  const speeds = [base, paths[1], dir].map((p) => {
    const data = read(p, 'pace', 'pace.json');
    for (const r of data.rows) assert.equal(file(p, 'pace', r.name + '.png'), r.image);
    return data;
  });
  const impact = read(dir, 'wall', 'wall.json');
  for (const take of impact.sessions)
    for (const img of take.images)
      assert.equal(file(dir, 'wall', take.name + '-' + img.tick + '.png'), img.sha);
  const fleet = read(dir, 'fleet', 'hood.json');
  for (const row of fleet) {
    assert.equal(row.a.sha, file(dir, 'old-fleet', row.key + '.png'));
    assert.equal(row.b.sha, file(dir, 'fleet', row.key + '.png'));
  }
  const approach = [];
  for (const track of ['gp', 'north'])
    for (const mode of ['hood', 'chase'])
      for (const backend of backends) {
        const k = [track, mode, backend].join('-');
        approach.push(
          [
            [dir, 'old-aim'],
            [dir, 'aim'],
            [crest, 'aim'],
          ].map(([root, d]) => {
            const data = read(root, d, k + '.json');
            const marks = readdirSync(join(root, d))
              .filter((name) => name.startsWith(k + '-') && name.endsWith('.png'))
              .map((name) => Number(name.slice(k.length + 1, -4)));
            for (const r of data.rows) {
              const hits = marks.filter((m) => Math.abs(m - r.metres) < 1);
              assert.equal(hits.length, 1);
              r.mark = hits[0];
              assert.equal(file(root, d, k + '-' + r.mark + '.png'), r.image);
            }
            return data;
          }),
        );
      }
  return {
    chase,
    speeds,
    impact,
    fleet,
    approach,
    axes: [base, dir].map((p) => read(p, 'axes', 'camera', 'summary.json')),
    hood: views(join(dir, 'old-hood'), true),
    newHood: views(join(dir, 'hood'), true),
    crestHood: views(join(crest, 'hood'), true),
    reduced: views(join(dir, 'reduced')),
    quietHood: views(join(dir, 'reduced-hood'), true),
  };
}

const report = saved ? JSON.parse(gunzipSync(readFileSync(output))) : collect();
const { chase, speeds, impact, fleet, approach, axes, hood, newHood, reduced, quietHood } = report;
const stock = chase[0],
  result = chase[5],
  guide = chase[6],
  browser = stock.results['broad-webgpu'].chrome;
assert.equal(result.build.version, version);
assert.equal(new Set(chase.map((x) => x.build.revision)).size, stages.length);
for (const [i, r] of chase.entries()) {
  checkViews(stages[i], stock, r);
  if (i)
    assert(
      r.gate.length === 20 &&
        r.gate.every((g) => g.b.range + 1 >= g.a.range * 0.9 && g.b.clipped <= g.a.clipped + 0.02),
    );
}
assert.deepEqual(report.crestHood.build, guide.build);
for (const [mode, a, b] of [
  ['chase', result, guide],
  ['hood', newHood, report.crestHood],
]) {
  checkViews('crest ' + mode, a, b);
  for (const [key, r] of Object.entries(a.results)) {
    const sample = b.results[key];
    assert.deepEqual(sample.camera, r.camera);
    assert.deepEqual(sample.frames, r.frames);
  }
}
for (const v of [newHood, reduced, quietHood]) assert.deepEqual(v.build, result.build);
const { cameraRevision, ...old } = hood.build;
assert.match(cameraRevision, /^[a-f0-9]{40}$/);
assert.deepEqual(old, result.build);
checkViews('reduced', stock, reduced, true);
checkViews('hood', hood, newHood);
checkViews('reduced hood', hood, quietHood, true);
for (const group of axes) {
  assert.equal(group.length, 16);
  for (const v of group) if (v.scene === 'merge') assert.equal(v.visibleSamples, 25);
}

for (const [k, r] of speeds.entries()) {
  assert.equal(r.chrome, browser);
  assert.deepEqual(r.build, chase[[0, 1, 5][k]].build);
  assert.equal(r.rows.length, 30);
  for (const [i, s] of r.rows.entries()) {
    const a = speeds[0].rows[i];
    for (const f of ['name', 'clip', 'metres', 'frame', 'trajectory', 'state'])
      assert.deepEqual(s[f], a[f]);
    assert(s.calls <= 100 && s.calls > 0 && s.flow > 0);
  }
  const mid = r.rows.filter((s) => s.metres === 54 && s.backend === 'WebGPU');
  const [b, p, slow, medium, fast] = mid;
  assert(Math.abs(b.distance - p.distance) < 0.01);
  assert(slow.flow < medium.flow && medium.flow < fast.flow);
  if (k === 2) {
    assert(fast.distance < 9 && fast.flow > speeds[0].rows.find((s) => s.name === fast.name).flow);
    assert(
      Math.abs(slow.distance - speeds[0].rows.find((s) => s.name === slow.name).distance) < 0.05,
    );
  }
  console.log(
    'speed',
    k,
    mid.map((s) => [s.clip, s.distance.toFixed(3), s.flow.toFixed(3)]),
  );
}

assert.deepEqual(impact.build, result.build);
assert.equal(impact.chrome, browser);
assert.equal(impact.sessions.length, 6);
let impactState;
for (const { name, images, rows } of impact.sessions) {
  assert.equal(images.length, 7);
  assert.equal(rows.length, 298);
  const state = rows.map(({ tick, speed, impulse, position, rotation }) => ({
    tick,
    speed,
    impulse,
    position,
    rotation,
  }));
  impactState ??= state;
  assert.deepEqual(state, impactState);
  assert(rows[147].impulse > 10000 && rows.at(-1).position.x < 4);
  const control = name.endsWith('-unlimited');
  if (control) assert(rows.some((s) => s.gap < 0));
  for (const r of rows) {
    assert(r.calls > 0 && r.calls <= 100 && r.scale === 1);
    if (!control) assert(r.gap >= 0.399 && r.lost === 0 && r.car <= 1);
    if (name.endsWith('-reduced')) assert.equal(r.fov, 64);
  }
  console.log(
    name,
    rows.filter((x) => x.gap < 0).length,
    Math.min(...rows.map((x) => x.gap)).toFixed(3),
  );
}
assert.equal(new Set(fleet.map((s) => s.key)).size, 32);
for (const { a, b } of fleet) {
  assert.equal(a.cameraRevision, cameraRevision);
  assert.equal(b.revision, result.build.revision);
  assert.deepEqual(a.state, b.state);
  assert.equal(b.heights.length, 3);
  assert(b.heights.every((h, i) => h > 24 && h < 160 && h < a.heights[i]));
}
for (const k of ['a', 'b']) {
  const h = fleet.flatMap((row) => row[k].heights);
  console.log('hood', k, h.length, Math.min(...h), Math.max(...h));
}
assert.equal(approach.length, 8);
for (const [prior, current, marked] of approach) {
  assert.deepEqual(marked.build, guide.build);
  for (const k of ['key', 'chrome', 'start', 's', 'pack']) assert.deepEqual(marked[k], current[k]);
  assert.equal(marked.rows.length, current.rows.length);
  for (const k of ['key', 'chrome', 'start', 's', 'pack']) assert.deepEqual(prior[k], current[k]);
  assert.equal(current.chrome, browser);
  assert.equal(prior.build.cameraRevision, cameraRevision);
  assert.equal(prior.build.zip, result.build.zip);
  assert.equal(current.build.zip, result.build.zip);
  assert.equal(current.rows.length, prior.rows.length);
  const onset = (r) => r.rows.find((x) => x.shown.area >= 10).metres;
  console.log(
    current.key,
    onset(prior).toFixed(2),
    onset(current).toFixed(2),
    onset(marked).toFixed(2),
  );
  const isCrest = current.key.startsWith('north');
  assert(onset(marked) >= (isCrest ? 80 : onset(current)));
  assert.equal(current.rows.length, isCrest ? 21 : 36);
  assert(onset(current) >= onset(prior));
  for (const [i, { shown, max, state, metres }] of current.rows.entries()) {
    const before = prior.rows[i];
    const after = marked.rows[i];
    assert.deepEqual(after.state, state);
    assert.equal(after.metres, metres);
    if (isCrest) {
      assert(after.shown.affected > 0 && after.shown.affected === after.max.affected);
      assert.equal(after.shown.area, after.max.area);
      if (shown.area >= 10) assert(after.shown.area >= 10);
    } else {
      assert.deepEqual(after.shown, shown);
      assert.deepEqual(after.max, max);
    }
    const { camera, ...car } = state,
      { camera: original, ...same } = before.state;
    assert.equal(camera.length, original.length);
    assert.deepEqual(car, same);
    assert.equal(metres, before.metres);
    assert(
      shown.area <= max.area && shown.area <= shown.affected && shown.affected <= max.affected,
    );
    if (before.shown.area >= 10) {
      assert(shown.area >= 10);
      assert(shown.area / max.area >= (0.9 * before.shown.area) / before.max.area);
    }
  }
}
if (!saved) writeFileSync(output, gzipSync(JSON.stringify(report), { level: 9 }));
