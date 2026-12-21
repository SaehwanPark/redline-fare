import { hash } from './art-water-strikes.mjs';
import { contactSheet } from './art-sheets.mjs';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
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

export function streets(root, subdir = 'quay') {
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
export function stills(version, dir, red, previous, priorWater) {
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
        [earlier, dir].map((root) =>
          join(root, root === red ? 'controlled' : subdir, b + '-' + name + '.png'),
        ),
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

function checkPedal(view) {
  const tape = Buffer.alloc(view.pedal.length * 72);
  assert.equal(view.frames.at(-1).state.tick, view.pedal.length);
  for (const [i, t] of view.pedal.entries()) {
    assert(Number.isFinite(t) && t >= 0 && t <= 1);
    tape.writeDoubleLE(t, i * 72);
    tape.writeDoubleLE(1, i * 72 + 56);
  }
  for (const f of view.frames)
    assert.equal(
      f.state.input,
      createHash('sha256')
        .update(tape.subarray(0, f.state.tick * 72))
        .digest('hex'),
    );
}

// Compare the physical pedal trace as well as the held key. Only the
// original, unrestricted W run can have load-dependent pedal differences.
function heldKey(controls, matched, current) {
  for (const [i, control] of controls.entries()) {
    const y = current[i],
      x = matched[i];
    assert.deepEqual(control.build, x.build);
    assert.deepEqual(control.settings, x.settings);
    assert.equal(control.chrome, y.chrome);
    assert.equal(control.seed, y.seed);
    assert.equal(control.views.length, paths.length);
    for (const [j, v] of control.views.entries()) {
      const prior = x.views[j],
        now = y.views[j];
      assert.deepEqual(prior.scene, v.scene);
      assert.deepEqual(prior.pedal, now.pedal);
      for (const take of [v, prior, now]) checkPedal(take);
      const change = now.pedal.findIndex((t, k) => t !== v.pedal[k]) + 1;
      assert.equal(change, [358, 530, 677, 0, 0][j]);
      if (change) assert(change > hit[j]);
      assert.equal(v.frames.length, now.frames.length);
      for (const [k, f] of v.frames.entries()) {
        assert.equal(f.state.first, 0);
        assert.equal(f.frame, now.frames[k].frame);
        assert.deepEqual(f.state, controls[0].views[j].frames[k].state);
        if (!change || f.state.tick < change) assert.deepEqual(f.state, prior.frames[k].state);
      }
    }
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

export function checkViews(base, data) {
  const { build, photos } = data;
  checkPhotos(base.opening.reference, photos, build);
  heldKey(base.opening.keyboard, base.opening.reference, photos);
  checkPhotos(base.opening.halls, data.halls, build, 'halls');
  checkPhotos(base.opening.mirrors, data.mirrors, build, 'mirrors');
}
