import { readJourneys, checkJourneys } from './art-journeys.mjs';
import { hash, packed, save, strikes } from './art-water-strikes.mjs';
import { contactSheet } from './art-sheets.mjs';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const [version, dir, original, red, uncorrected, invalid, previous, priorWater] =
  process.argv.slice(2);
const first = version === '1.31.0';
assert(first || version === '1.31.1');
const metrics = (v) => join('docs', 'metrics', v + '-waterfront.json.gz');
const read = (root, file) => JSON.parse(readFileSync(join(root, file + '.json'), 'utf8'));
const paths = ['river', 'club', 'lamps', 'arch', 'arch-night'];
const hit = [356, 529, 676, 0, 0];
const halls = [
  'museum-west',
  'museum-east',
  'museum-south',
  'station-east',
  'station-front',
  'station-clock',
  'station-east-night',
  'station-south',
];
const hallHit = [629, 608, 423, 284, 594, 544, 420, 656];
const mirrors = [
  'mirror-dusk',
  'mirror-club',
  'mirror-night',
  'mirror-sky',
  'mirror-span',
  'mirror-station',
];
const mirrorHit = [356, 412, 412, 328, 328, 368];
const backends = ['WebGPU', 'WebGL2'];

function streets(root, subdir = 'quay') {
  return backends.map((b) => {
    const data = read(root, subdir + '/' + b);
    for (const v of data.views)
      for (const f of v.frames) {
        const file = b + '-' + v.scene.id + '-' + f.frame + '.png';
        assert.equal(f.png, hash(join(root, subdir, file)));
      }
    return data;
  });
}
function stills() {
  const out = join('docs', 'images', 'art', version);
  mkdirSync(out, { recursive: true });
  for (const b of backends) {
    for (const [file, keys] of [
      ['walk', ['river-48', 'club-81', 'lamps-81', 'lamps-110']],
      ['gate', ['arch-81', 'arch-night-81']],
      [
        'mirrors',
        [
          'mirror-dusk-48',
          'mirror-club-48',
          'mirror-night-71',
          'mirror-sky-71',
          'mirror-span-71',
          'mirror-station-71',
        ],
      ],
      ['impact', ['river-71', 'club-110', 'lamps-131']],
      [
        'halls',
        [
          'museum-west-12',
          'museum-east-81',
          'station-east-night-12',
          'station-clock-81',
          'station-south-12',
        ],
      ],
    ]) {
      const subdir = file === 'mirrors' || file === 'halls' ? file : 'quay';
      const earlier = file === 'mirrors' ? priorWater : file === 'halls' ? previous : red;
      const sources = keys.flatMap((name) =>
        [earlier, dir].map((root) => join(root, subdir, b + '-' + name + '.png')),
      );
      contactSheet(
        out,
        file + '-' + b.toLowerCase() + '.jpg',
        sources,
        2,
        640,
        360,
        'scale=640:360:flags=lanczos',
      );
    }
  }
}
function rejected() {
  const trial = packed(invalid);
  const rows = trial.rows.filter(
    (r) => !r.hit || !r.contact || r.contact.error > 0.002 || r.overWater,
  );
  assert.equal(rows.length, 15);
  const points = trial.points.filter((t) => rows.some((r) => r.name === t.name));
  assert.equal(points.length, 1);
  return { seed: trial.seed, points, rows };
}
function collect() {
  const build = read(dir, 'merge-webgpu.trace').build;
  assert.equal(build.zip, hash('artifacts/redline-fare-' + version + '.zip'));
  const opening = first
    ? {
        reference: streets(red),
        halls: streets(previous, 'halls'),
        mirrors: streets(priorWater, 'mirrors'),
        drives: packed(join(original, 'waterfront.json.gz')),
        invalidStarts: rejected(),
      }
    : undefined;
  return {
    build,
    opening,
    photos: streets(dir),
    halls: streets(dir, 'halls'),
    mirrors: streets(dir, 'mirrors'),
    journeys: readJourneys(dir),
    drives: packed(join(dir, 'waterfront.json.gz')),
    contacts: strikes(build, dir, uncorrected),
  };
}

function checkBeam(earlier, current) {
  for (const entry of [earlier, current]) {
    for (const region of Object.values(entry.repeat))
      assert.deepEqual(region, { changed: 0, peak: 0 });
  }
  assert(earlier.pools.water.changed > 0 && earlier.pools.water.peak > 8);
  assert.equal(current.pools.water.peak, 0);
  assert.equal(current.wall.water.peak, 0);
  for (const side of ['left', 'right']) {
    assert.equal(earlier.wall[side].peak, 0);
    assert(current.wall[side].changed > 0 && current.wall[side].peak > 8);
  }
}

function checkPhotos(before, after, build, group = 'quay') {
  const hall = group === 'halls',
    mirror = group === 'mirrors';
  const collisionTicks = mirror ? mirrorHit : hall ? hallHit : hit;
  assert.equal(before.length, 2);
  assert.equal(after.length, 2);
  for (const [i, b] of backends.entries()) {
    const x = before[i],
      y = after[i];
    assert.deepEqual(
      x.build,
      mirror
        ? {
            version: '1.31.0',
            revision: 'bb7efa0a24f28dfdfa4506e72b79e2c3c98a39ce',
            zip: 'c207adcd7072f0f4e063f32df76299e3ba426ae2c88b9b7ad0ca7b3c9b77ca6c',
          }
        : hall
          ? {
              version: '1.31.0',
              revision: 'd483875dc40186f73af069c0986f347dfc3de828',
              zip: '9089f65375aef532e5641496c91bbb81a3f8ebb29d163d83f50214b338e90f43',
            }
          : {
              version: '1.30.1',
              revision: '8b37c556cf7412ef1ab6a4cc6c7cfb44cfa4c98b',
              zip: '7292390d295a4eda805303615bb3d21574f5702d31986abd152263aa2a6e7812',
            },
    );
    assert.deepEqual(y.build, build);
    assert.equal(x.seed, y.seed);
    assert.equal(y.seed, 20261219);
    assert.equal(x.chrome, y.chrome);
    assert.deepEqual(x.settings, y.settings);
    assert.equal(y.settings.graphics, 'quality');
    assert.equal(y.settings.scheme, 'keyboard');
    assert.deepEqual(
      y.views.map((v) => v.scene.id),
      mirror ? mirrors : hall ? halls : paths,
    );
    assert.equal(x.views.length, y.views.length);
    for (const [j, v] of y.views.entries()) {
      const a = x.views[j];
      assert.deepEqual(a.scene, v.scene);
      if (v.scene.id === 'mirror-night' || v.scene.id === 'mirror-station')
        checkBeam(a.light, v.light);
      assert.deepEqual(
        v.frames.map((f) => f.frame),
        !mirror && (hall || j) ? [12, 54, 81, 96, 110, 131] : [12, 48, 71, 90],
      );
      assert.equal(a.frames.length, v.frames.length);
      for (const [k, f] of v.frames.entries()) {
        const r = a.frames[k];
        if (group === 'quay') assert.equal(r.state.first, 0);
        assert.equal(r.state.input, f.state.input);
        assert.equal(f.state.car, 'ff_compact');
        assert.equal(f.state.camera.length, 17);
        assert.match(f.state.trajectory, /^[0-9a-f]{64}$/);
        assert.equal(r.frame, f.frame);
        assert.equal(f.state.tick, f.frame * 6);
        assert.equal(r.state.tick, f.state.tick);
        assert(f.actual.includes(b) && r.actual.includes(b) && f.calls > 0 && f.calls <= 100);
        const tick = collisionTicks[j];
        assert.equal(f.state.first, tick <= f.state.tick ? tick : 0);
        if (hall || mirror || !f.state.first) assert.deepEqual(f.state, r.state);
        assert.deepEqual(f.state, after[0].views[j].frames[k].state);
        assert.deepEqual(r.state, before[0].views[j].frames[k].state);
      }
    }
  }
}

function checkDrives(a, b, revision) {
  assert.equal(a.revision, 'ac958bf1aee4162e4042ccfaa6c97368e66056ce');
  assert.equal(b.revision, revision);
  assert.equal(a.seed, 20261219);
  assert.equal(a.seed, b.seed);
  assert.deepEqual(a.gas, b.gas);
  assert.deepEqual(a.paths, b.paths);
  assert.equal(a.rows.length, 120);
  assert.equal(b.rows.length, 120);
  assert.equal(a.rows.filter((r) => !r.pass).length, 112);
  assert.equal(new Set(b.rows.map((r) => r.id + '/' + r.car)).size, 120);
  for (const [i, r] of b.rows.entries()) {
    const old = a.rows[i];
    assert.equal(r.car, old.car);
    assert.equal(r.id, old.id);
    assert.equal(old.first, 0);
    assert(r.pass);
    const limit = a.paths.find((p) => p[0] === r.id)[4];
    if (limit) assert(r.first > 0 && r.furthest < limit);
    else assert.deepEqual(r, old);
  }
}

const data = dir ? collect() : packed(metrics(version));
const base = first ? data : packed(metrics('1.31.0'));
const { build, journeys, photos, drives, contacts } = data;
assert.equal(build.version, version);
if (!dir) {
  assert.deepEqual(build, packed('docs/metrics/' + version + '-art.json.gz').build);
  strikes(build, undefined, undefined, contacts);
}
checkPhotos(base.opening.reference, photos, build);
checkPhotos(base.opening.halls, data.halls, build, 'halls');
checkPhotos(base.opening.mirrors, data.mirrors, build, 'mirrors');
checkDrives(base.opening.drives, drives, build.revision);
checkJourneys(journeys, build.revision);
if (!first) {
  assert.deepEqual(contacts, base.contacts);
  assert.deepEqual(drives, { ...base.drives, revision: build.revision });
  for (const [i, b] of photos.entries()) {
    for (const [j, v] of b.views.entries()) {
      assert.deepEqual(
        v.frames.map((f) => f.state),
        base.photos[i].views[j].frames.map((f) => f.state),
      );
    }
  }
}
if (dir) {
  if (first) stills();
  save(metrics(version), data);
}
console.log(version, build.revision, '120 crossings, 200 stills, 14528 strikes verified');
