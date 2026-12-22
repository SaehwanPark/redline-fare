import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { compareMasks } from './art-shops.mjs';
import { contactSheet } from './art-sheets.mjs';
import { packed, save, hash } from './art-water-strikes.mjs';
import { dialPixels, contrast } from './art-dial.mjs';

const before = '1.33.0',
  version = '1.34.0';
const prefix = 'docs/images/art/' + version;
const path = 'docs/metrics/' + version + '-depth.json.gz';
const [a, b] = process.argv.slice(2);
const backends = ['WebGPU', 'WebGL2'];
const times = {
  morning_rush: '07:30',
  midday: '12:30',
  evening_rush: '18:00',
  late_night: '01:00',
};
const sites = ['city', 'old', 'court', 'door', 'gate'];
const digest = /^[a-f0-9]{64}$/;
const id = (site, stage) => 'dial-' + site + '-' + stage;
const png = (dir, gpu, key, frame = 64) =>
  join(dir, 'dial', gpu + '-' + key + '-' + frame + '.png');

function shots(dir, gpu) {
  const report = JSON.parse(readFileSync(join(dir, 'dial', gpu + '.json'), 'utf8'));
  for (const v of report.views)
    for (const f of v.frames) {
      const file = png(dir, gpu, v.scene.id, f.frame);
      assert.equal(f.png, hash(file));
      if (/^dial-(city|old)-/.test(v.scene.id)) f.dial = dialPixels(file, v.scene, f);
    }
  return report;
}
function gallery(gpu) {
  const images = {};
  function sheet(label, paths, cols, w, h, filter) {
    const name = label + '-' + gpu.toLowerCase() + '.jpg';
    contactSheet(prefix, name, paths, cols, w, h, filter);
    images[name] = hash(join(prefix, name));
  }
  const pairs = (site, stage) => [a, b].map((dir) => png(dir, gpu, id(site, stage)));
  const dials = ['city', 'old'].flatMap((site) =>
    [a, b].flatMap((dir) => Object.keys(times).map((t) => png(dir, gpu, id(site, t)))),
  );
  sheet('clock', dials, 4, 288, 288, 'crop=144:144:568:0,scale=288:288:flags=lanczos');
  sheet(
    'hall',
    [
      ...pairs('court', 'morning_rush'),
      ...pairs('court', 'late_night'),
      ...pairs('door', 'late_night'),
      ...pairs('gate', 'midday'),
    ],
    2,
    800,
    360,
    'crop=1280:576:0:0,scale=800:360:flags=lanczos',
  );
  sheet(
    'window',
    ['broad', 'parkway', 'old-city'].flatMap((site) =>
      [a, b].map((dir) => join(dir, site + '-' + gpu.toLowerCase() + '.png')),
    ),
    2,
    840,
    315,
    'crop=1280:480:0:0,scale=840:315:flags=lanczos',
  );
  return images;
}
function collect() {
  mkdirSync(prefix, { recursive: true });
  return {
    masks: packed(join(b, 'shops.json.gz')),
    sets: backends.map((gpu) => ({
      gpu,
      first: shots(a, gpu),
      last: shots(b, gpu),
      images: gallery(gpu),
    })),
  };
}
function verify(data) {
  const builds = [before, version].map((v) => packed('docs/metrics/' + v + '-art.json.gz'));
  assert.deepEqual(
    data.sets.map((s) => s.gpu),
    backends,
  );
  const keys = Object.keys(times).flatMap((t) => sites.map((site) => id(site, t)));
  const angles = [[], []];
  let calls = 0;
  for (const { gpu, first, last, images } of data.sets) {
    assert.deepEqual(first.build, builds[0].build);
    assert.deepEqual(last.build, builds[1].build);
    assert.equal(first.chrome, last.chrome);
    assert.deepEqual(first.settings, last.settings);
    assert.deepEqual(
      Object.keys(images),
      ['clock', 'hall', 'window'].map((k) => k + '-' + gpu.toLowerCase() + '.jpg'),
    );
    for (const [name, value] of Object.entries(images))
      assert.equal(value, hash(join(prefix, name)));
    for (const run of [first, last]) {
      assert.equal(run.seed, 20261219);
      assert.equal(run.settings.graphics, 'quality');
      assert.deepEqual(
        run.views.map((v) => v.scene.id),
        keys,
      );
      for (const [i, v] of run.views.entries()) {
        const original = data.sets[0].first.views[i];
        assert.deepEqual(v.scene, original.scene);
        assert.deepEqual(
          v.frames.map((f) => f.frame),
          [48, 64],
        );
        for (const [index, f] of v.frames.entries()) {
          const base = original.frames[index];
          assert.equal(f.label, times[v.scene.stage]);
          assert(f.actual.includes(gpu) && digest.test(f.png));
          assert(f.calls > 0 && f.calls <= 100);
          calls = Math.max(calls, f.calls);
          assert.deepEqual(f.state, base.state);
          assert.equal(f.state.tick, f.frame * 6);
          assert.equal(f.state.first, 0);
          assert.equal(f.state.car, 'ff_compact');
          assert.equal(f.state.camera.length, 17);
          assert(digest.test(f.state.input) && digest.test(f.state.trajectory));
          if (run === last) assert.notEqual(f.png, first.views[i].frames[index].png);
          if (i % 5 >= 2) continue;
          assert.equal(f.dial.length, 2);
          for (const [j, ray] of f.dial.entries()) {
            assert.equal(ray.length, 6);
            for (const sample of ray) {
              assert.equal(sample.length, 3);
              for (const [x, y, l] of sample)
                assert(
                  x > 568 &&
                    x < 712 &&
                    y > 0 &&
                    y < 144 &&
                    Number.isInteger(l) &&
                    l >= 0 &&
                    l <= 255,
                );
            }
            const value = contrast(ray);
            if (run === last) {
              angles[j].push(value);
              assert(value >= 64, v.scene.id + ' ' + gpu + ' hand ' + j + ' ' + value);
            } else assert(Math.abs(value) <= 5);
          }
        }
      }
    }
  }
  assert.deepEqual(
    data.masks.map((m) => m.name),
    backends.flatMap((g) =>
      ['broad', 'merge', 'parkway', 'old-city'].map((s) => s + '-' + g.toLowerCase()),
    ),
  );
  for (const m of data.masks) {
    for (const [i, build] of [m.before, m.after].entries()) {
      assert.deepEqual(build, builds[i].build);
      assert.equal(m.input, builds[i].files[m.name].trace.state.input);
    }
    const match = compareMasks(m.a, m.b);
    assert.deepEqual(match, { missing: m.missing, ok: true });
    assert(Object.values(match.missing).every((v) => v === 0));
  }
  assert.deepEqual(
    angles.map((s) => s.length),
    [32, 32],
  );
  console.log(
    '80 matched frames, 32 clock faces, minimum hand contrasts',
    angles.map((v) => Math.min(...v)),
    'maximum calls',
    calls,
  );
}
assert(Boolean(a) === Boolean(b));
const data = a ? collect() : packed(path);
verify(data);
if (a) save(path, data);
