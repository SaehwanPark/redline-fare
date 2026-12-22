import assert from 'node:assert/strict';
import { join } from 'node:path';
import { dialPixels, contrast } from './art-dial.mjs';
import { file, read } from './art-camera-views.mjs';
import { packed, save } from './art-water-strikes.mjs';

// Replay the same clock and skyline shots, including those where the
// guide and hour hand can compete. Keep the heap sampling separate
// from the ten uninterrupted runs used to judge frame intervals.
const [version, before, dir] = process.argv.slice(2);
assert(/^\d+\.\d+\.\d+$/.test(version));
assert.equal(!!before, !!dir);
const path = 'docs/metrics/' + version + '-urban-sampling.json.gz';
const references = packed('docs/metrics/1.34.0-depth.json.gz').sets;
const { build, previous } = packed('docs/metrics/' + version + '-art.json.gz');

function collect({ gpu }) {
  const name = gpu.toLowerCase();
  const dials = read(dir, 'dial', gpu + '.json');
  for (const v of dials.views)
    for (const frame of v.frames) {
      const png = join(dir, 'dial', gpu + '-' + v.scene.id + '-' + frame.frame + '.png');
      assert.equal(frame.png, file(png));
      if (/^dial-(city|old)-/.test(v.scene.id)) frame.dial = dialPixels(png, v.scene, frame);
    }
  const profiles = [before, dir].map((d, i) => ({
    build: i ? build : previous,
    passes: ['sample-a', 'sample-b'].map((label) => read(d, label, name + '.json')),
  }));
  const steps = read(dir, 'steady', 'old-city-' + name + '.steps.json').filter((r) =>
    ['control', 'reflections'].includes(r.part),
  );
  return { dials, profiles, steps };
}
const data = dir ? references.map(collect) : packed(path);
assert.equal(data.length, 2);
for (const [i, { dials, profiles, steps }] of data.entries()) {
  const { gpu, last } = references[i];
  assert.deepEqual(dials.build, build);
  assert.deepEqual(dials.settings, last.settings);
  assert.equal(dials.seed, 20261219);
  assert.equal(dials.views.length, 20);
  const hands = [[], []];
  for (const [j, v] of dials.views.entries()) {
    const prior = last.views[j];
    assert.deepEqual(v.scene, prior.scene);
    assert.equal(v.frames.length, 2);
    for (const [k, f] of v.frames.entries()) {
      const old = prior.frames[k];
      assert.deepEqual(f.state, old.state);
      for (const key of ['frame', 'actual', 'label']) assert.equal(f[key], old[key]);
      assert(f.calls > 0 && f.calls <= 100);
      if (!old.dial) continue;
      assert.equal(f.dial.length, 2);
      for (const [p, samples] of f.dial.entries()) {
        assert.equal(samples.length, 6);
        const value = contrast(samples);
        assert(value >= 64);
        hands[p].push(value);
      }
    }
  }
  assert.deepEqual(
    hands.map((a) => a.length),
    [16, 16],
  );
  assert.deepEqual(
    profiles.map((p) => p.build),
    [previous, build],
  );
  for (const { passes } of profiles) {
    assert.equal(passes.length, 2);
    for (const p of passes) {
      assert.equal(p.chrome, dials.chrome);
      assert.equal(p.backend, gpu.toLowerCase());
      assert.deepEqual([p.interval, p.startFrame, p.frames], [4096, 1000, 2422]);
      assert(p.bytesPerFrame > 0 && p.categories.renderer > 0);
    }
  }
  assert.deepEqual(
    steps.map((r) => [r.part, r.pass]),
    [
      ['control', 1],
      ['control', 2],
      ['reflections', 1],
      ['reflections', 2],
    ],
  );
  for (const r of steps) {
    assert.equal(r.times, 32768);
    assert.equal(
      r.total,
      Object.values(r.labels).reduce((a, b) => a + b, 0),
    );
  }
  console.log(
    gpu,
    'hands',
    hands.map((a) => Math.min(...a)),
    'renderer estimates',
    profiles.map((p) => p.passes.map((r) => r.categories.renderer)),
    'loop',
    steps.map((r) => (r.total / r.times).toFixed(2)),
  );
}
if (dir) save(path, data);
