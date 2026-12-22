import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { file, read, backends } from './art-camera-views.mjs';
import { checkResponses } from './art-curb-rides.mjs';
import { measure, decode } from './art-skyline-mask.mjs';
import { contactSheet, frame } from './art-sheets.mjs';
import { packed, save } from './art-water-strikes.mjs';

const models = ['commuter', 'hesitant', 'heavy'];
const times = ['midday', 'late_night'];
const poses = ['rear', 'front'];
const tests = (side) =>
  side === 'rear'
    ? ['off', 'brake', 'left', 'right', 'both', 'again']
    : ['off', 'left', 'right', 'again'];
const prefix = (stage, api) => stage + '-' + api;
const light = (p, mode) => p[mode].delta;
const [version, ...dirs] = process.argv.slice(2);
const preflight = dirs.at(-1) === '--preflight';
if (preflight) dirs.pop();
assert(version && ((!preflight && !dirs.length) || dirs.length === 2));
const archive = 'docs/metrics/' + version + '-traffic-lamps.json.gz';
const album = preflight ? join(dirs[1], 'inspection') : 'docs/images/art/' + version;
function capture(dir) {
  const manifest = read(dir, 'candidate.json');
  assert.equal(manifest.zip, file(dir, 'sample.zip'));
  const views = times.flatMap((stage) =>
    backends.map((api) => {
      const base = join(dir, 'ramp', prefix(stage, api));
      const v = read(base + '.json');
      let idle;
      for (const row of v.rows) {
        const path = base + '-' + row.file;
        assert.equal(row.hash, file(path));
        const pixels = frame(path, 'null');
        if (row.mode === 'off') idle = pixels;
        else row.delta = measure(idle, pixels);
      }
      console.log(manifest.version, stage, api);
      return v;
    }),
  );
  return { manifest, views };
}

function layout(source, side) {
  const left = decode(light(source, 'left')),
    right = decode(light(source, 'right'));
  const brake = side === 'rear' ? decode(light(source, 'brake')) : null;
  const both = brake ? decode(light(source, 'both')) : null;
  const repeat = decode(light(source, 'again'));
  let clash = 0,
    mismatch = 0,
    wrong = 0,
    top = 0;
  for (let i = 0; i < left.data.length; i++) {
    const l = left.data[i],
      r = right.data[i],
      b = brake?.data[i] ?? 0;
    if (l & r || l & b || r & b) clash++;
    if (both && (l | r | b) !== both.data[i]) mismatch++;
    const x = (i % 160) * 8;
    if ((side === 'rear' ? x < 640 : x >= 640) ? r : l) wrong++;
    // The high stop lamp is the only changed area on the centre line.
    if (x >= 576 && x < 704 && b) top += b.toString(2).split('1').length - 1;
  }
  return {
    left: left.count,
    right: right.count,
    brake: brake?.count,
    repeat: repeat.count,
    peak: light(source, 'again').peak,
    clash,
    mismatch,
    wrong,
    top,
  };
}

function verify({ manifest, views }, old) {
  const { version: v, zip, revision } = manifest;
  assert.equal(v, old ? '1.37.0' : version);
  if (!preflight)
    assert.deepEqual(
      { version: v, zip, revision },
      packed('docs/metrics/' + v + '-art.json.gz').build,
    );
  assert.equal(views.length, 4);
  const samples = [];
  for (const [i, view] of views.entries()) {
    const { rows, responses, stage, api, build, seed, chrome } = view;
    const before = data.groups[0].views[i];
    assert.deepEqual(
      [stage, api, seed],
      [times[i >> 1], backends[i % 2], i < 2 ? 20261219 : 20261221],
    );
    assert.deepEqual(build, { version: v, zip, revision });
    assert.equal(chrome, data.groups[0].views[0].chrome);
    checkResponses(manifest.files, responses);
    assert.equal(rows.length, 30);
    let j = 0;
    for (const name of models)
      for (const side of poses) {
        const states = {};
        for (const mode of tests(side)) {
          const row = rows[j];
          assert.deepEqual(
            [row.name, row.side, row.mode, row.file],
            [name, side, mode, [name, side, mode].join('-') + '.png'],
          );
          assert.equal(row.tick, 246);
          assert.equal(row.stage, stage);
          assert.equal(row.glow, i >> 1);
          assert.equal(row.backend, i % 2 ? 'WebGPU→WebGL2' : 'WebGPU');
          assert.equal(row.bodies, 1);
          assert.equal(
            row.signals,
            mode === 'both' ? 2 : Number(mode === 'left' || mode === 'right'),
          );
          const braking = mode === 'brake' || mode === 'both';
          assert.equal(row.stops, Number(braking));
          assert.equal(row.brakes, Number(braking) * 2);
          assert.deepEqual(row.camera, before.rows[j].camera);
          if (states.off) assert.deepEqual(row.camera, states.off.camera);
          states[mode] = row;
          j++;
        }
        const stats = layout(states, side);
        samples.push(stats);
        assert(stats.left > 0 && stats.right > 0);
        if (side === 'rear') assert(stats.brake > 0 && stats.top > 0);
        assert.equal(stats.repeat, 0);
        assert(stats.peak <= 1);
        assert.deepEqual([stats.wrong, stats.clash, stats.mismatch], [0, 0, 0]);
      }
  }
  return samples;
}

function gallery() {
  mkdirSync(album, { recursive: true });
  const images = {};
  for (const stage of times)
    for (const api of backends) {
      const label = 'traffic-' + prefix(stage, api) + '.jpg';
      const paths = models.flatMap((name) =>
        dirs.flatMap((dir) =>
          ['front-left', 'rear-both'].map((caseName) =>
            join(dir, 'ramp', prefix(stage, api) + '-' + name + '-' + caseName + '.png'),
          ),
        ),
      );
      contactSheet(
        album,
        label,
        paths,
        4,
        342,
        228,
        'crop=780:520:250:110,scale=342:228:flags=area',
      );
      images[label] = file(album, label);
    }
  return images;
}
const data = dirs.length ? { groups: dirs.map(capture), images: gallery() } : packed(archive);
assert.equal(data.groups.length, 2);
assert.equal(Object.keys(data.images).length, 4);
const baseline = verify(data.groups[0], true);
const current = verify(data.groups[1], false);
for (const key of ['left', 'right', 'brake', 'top']) {
  const values = [],
    ratios = [];
  for (const [i, c] of current.entries()) {
    if (!baseline[i][key]) continue;
    assert(c[key] >= baseline[i][key], key + ' regressed at ' + i);
    values.push(c[key]);
    ratios.push(c[key] / baseline[i][key]);
  }
  console.log(key, values.length, Math.min(...values), Math.max(...values), Math.min(...ratios));
}
for (const [name, hash] of Object.entries(data.images)) assert.equal(file(album, name), hash);
if (dirs.length && !preflight) save(archive, data);
