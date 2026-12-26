import { archivePath } from './archive-path.mjs';
import { legible } from './art-light.mjs';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

const [version, previous, current] = process.argv.slice(2);
assert(/^\d+\.\d+\.\d+$/.test(version) && !!previous === !!current);
const output = join('docs', 'metrics', version + '-light.json.gz');
const archive = (path) => JSON.parse(gunzipSync(readFileSync(path)));
const scenes = ['broad', 'merge', 'parkway', 'old-city', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6'];
const backends = ['webgpu', 'webgl2'];
const crossings = ['north-day', 'north-night', 'south-day', 'south-night'];
function collect(dir) {
  const read = (key) => JSON.parse(readFileSync(join(dir, key + '.json'), 'utf8'));
  const hash = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
  const frame = (key) => hash(join(dir, key + '.png'));
  const { build } = read('broad-webgpu.trace');
  assert.equal(hash(archivePath(build.version)), build.zip);
  const captures = {},
    spans = {};
  for (const backend of backends) {
    for (const name of scenes) {
      const key = name + '-' + backend;
      const data = read(key + '.trace');
      assert.deepEqual(data.build, build);
      const { calls, triangles, tick } = read(key).result;
      const lights = read(key + '.lights');
      assert.equal(data.state.vehicle.tick, tick);
      assert.deepEqual(lights.baseline, { calls, triangles });
      const boarding =
        dir === current && name === 'old-city'
          ? read(key + '.boarding').map((s) => ({
              ...s,
              image: frame(key + '-boarding-' + s.state.tick),
            }))
          : undefined;
      captures[key] = { image: frame(key), state: data.state, lights, boarding };
    }
    for (const section of crossings) {
      const key = section + '-' + backend;
      const { stamp, id, rows, ...data } = read(key + '.portal');
      assert.equal(stamp, build.revision);
      assert.equal(id, key);
      spans[id] = { ...data, rows: rows.map((r) => ({ ...r, image: frame(r.key) })) };
    }
  }
  return { build, captures, spans };
}

const report = current
  ? {
      baseline: collect(previous),
      candidate: collect(current),
      swatches: archive(join(current, 'light.json.gz')),
    }
  : archive(output);
const { baseline: a, candidate: b, swatches } = report;
assert.equal(b.build.version, version);
assert.equal(swatches.pairs.length, 12);
let count = 0;
const used = new Set();
for (const pair of swatches.pairs) {
  assert.deepEqual(pair.before, a.build);
  assert.deepEqual(pair.after, b.build);
  assert.deepEqual(pair.state, b.captures[pair.name].state);
  for (const [k, old] of Object.entries(pair.baseline)) {
    assert(legible(old, pair.candidate[k]), pair.name + ' ' + k);
    used.add(pair.name + ' ' + k);
  }
}
assert.equal(used.size, 24);
for (const backend of backends) {
  let minRatio = Infinity,
    minArea = Infinity;
  for (const name of scenes) {
    const key = name + '-' + backend;
    const old = a.captures[key],
      current = b.captures[key];
    assert.deepEqual(old.state, current.state, key);
    const before = old.lights,
      after = current.lights;
    const track = name.startsWith('S');
    assert.deepEqual(before.lights, after.lights);
    assert.equal(after.lights.length, track ? 3 : 2);
    assert.deepEqual(before.map, [1024, 1024]);
    assert.deepEqual(after.map, [2048, 2048]);
    assert(before.partialAlpha > 0, key);
    assert.equal(after.partialAlpha, 0, key);
    for (const l of [before, after]) {
      assert(l.backend.toLowerCase().endsWith(backend));
      assert(l.baseline.calls <= 100 && l.noShadow.calls < l.baseline.calls);
      assert(l.noShadow.triangles < l.baseline.triangles && l.shadowDelta.changed > 0);
      assert(l.repeat.changed === 0 && l.brake.changed > 0 && l.brake.peak > 8);
    }
    if (before.headlights?.changed) assert(after.headlights.changed > 0);
    if (name === 'S5') {
      assert(before.ghost.changed > 0 && after.ghost.changed > 0 && after.ghost.peak > 8);
      assert(after.ghost.off.calls === after.baseline.calls - 1);
    }
    if (name === 'old-city') {
      assert(!before.human && after.human.changed >= 150);
      assert.deepEqual(after.human.off, before.baseline);
      const samples = current.boarding;
      assert.equal(samples[0].state.tick, current.state.vehicle.tick);
      assert.deepEqual(
        samples.map((p) => p.state.phase),
        ['to_pickup', 'to_pickup', 'to_pickup', 'pickup_stop', 'to_dropoff'],
      );
      for (const { state: s, light: l } of samples) {
        assert(s.calls <= 100 && s.collisions === 0 && Math.abs(s.displayed - s.speed) < 3.51);
        if (s.phase !== 'to_pickup') assert.equal(s.displayed, Math.round(s.speed));
        if (s.phase === 'to_dropoff') assert(!l.human);
        else assert(l.human.changed > 0);
      }
    }
    console.log(
      key,
      after.baseline.calls,
      'calls, shadows',
      after.baseline.calls - after.noShadow.calls,
      after.baseline.triangles - after.noShadow.triangles,
      'triangles, brake',
      before.brake.changed,
      after.brake.changed,
      'partial alpha',
      before.partialAlpha,
      after.partialAlpha,
      'beam',
      after.headlights?.changed ?? 0,
      'ghost',
      after.ghost?.changed ?? 0,
    );
  }
  for (const section of crossings) {
    const key = section + '-' + backend;
    const old = a.spans[key],
      pass = b.spans[key];
    assert.equal(pass.chrome, old.chrome);
    assert.equal(pass.pack, old.pack);
    assert.equal(pass.rows.length, section.startsWith('north') ? 7 : 12);
    assert.equal(old.rows.length, pass.rows.length);
    for (const [i, r] of pass.rows.entries()) {
      const prior = old.rows[i],
        u = prior.light,
        v = r.light;
      assert.equal(prior.key, r.key);
      assert.deepEqual(prior.state, r.state, r.key);
      for (const x of [u, v]) {
        assert(
          x.noise <= 1 &&
            x.road > 8 &&
            x.guide > 20 &&
            x.black < 0.05 &&
            x.clipped < 0.02 &&
            x.contrast > 5,
        );
      }
      assert(v.contrast + 1 >= u.contrast * 0.9 && v.guide >= u.guide * 0.9, r.key);
      minRatio = Math.min(minRatio, v.contrast / u.contrast);
      minArea = Math.min(minArea, v.guide / u.guide);
      count++;
    }
  }
  console.log(
    backend,
    'minimum guide contrast and area ratios',
    minRatio.toFixed(3),
    minArea.toFixed(3),
  );
}
assert.equal(count, 76);
if (current) writeFileSync(output, gzipSync(JSON.stringify(report), { level: 9 }));
