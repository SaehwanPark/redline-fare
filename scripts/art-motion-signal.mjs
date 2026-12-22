import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { join } from 'node:path';
import { sha } from './art-camera-views.mjs';
import { packed } from './art-water-strikes.mjs';
import { coverage, verifyCuts } from './art-motion-cuts.mjs';
import { rgba, stills } from './art-motion-hold.mjs';

import { explainStreet, freeze, occlusion, viewPath } from './art-motion-quay.mjs';

export function collectSignal(root, api, control) {
  return {
    first: control('release-cuts'),
    initial: control('merge-1'),
    confirmation: control('merge-3'),
    diagnostics: ['street', 'signal', 'wall'].map((folder) => control(folder)),
    street: freeze(root, api, 'street'),
    signal: freeze(root, api, 'signal'),
  };
}

const digest = (bytes) => Buffer.from(bytes).toString('hex');
const at = (take) => take.cuts.find((r) => r.layer === 'signals' && r.frame === 308);

// The initial WebGPU run failed the exact restoration gate. Reproduce
// both frames using a single observed colour change from a stationary
// scene with all three signal meshes turned off. The original run remains
// rejected. Both full repeats must pass with no changed pixels.
export function explainRestore(original, sample, path) {
  assert.throws(() => verifyCuts(original), /Street or terrain not restored/);
  const cut = at(original);
  const pixel = 301 * 1280 + 590;
  assert.equal(cut.change.changed, 0);
  assert.deepEqual(cut.repeat, { changed: 1, peak: 1, first: pixel });
  assert.deepEqual(cut.hashes[0], cut.hashes[1]);
  const raw = rgba(path, sample.full.png);
  assert.equal(digest(cut.hashes[0]), sha(raw));
  const observed = sample.bare.data.flatMap((r) => r.changes).filter(([i]) => i === pixel);
  assert(observed.length > 0);
  const [, a, b] = observed[0];
  assert.equal(raw.readUInt32LE(4 * pixel), a);
  raw.writeUInt32LE(b, 4 * pixel);
  assert.equal(digest(cut.hashes[2]), sha(raw));
  assert.deepEqual([a, b], [0xff2e3f57, 0xff2e4057]);
  return { pixel, a, b, repeats: observed.length };
}

function accepted(take, sample, frame) {
  const cut = take.cuts.find((row) => row.frame === frame);
  assert.deepEqual(cut.hashes[0], sample.full.data[0].hash);
  return verifyCuts(take);
}

export function reviewSignal(data, current, readControl, path) {
  const api = current.backend;
  const [first, initial, confirmation] = [data.first, data.initial, data.confirmation].map(
    readControl,
  );
  const diagnostics = data.diagnostics.map(readControl);
  assert.equal(diagnostics.length, 3);
  for (const run of [first, initial, confirmation]) {
    assert.deepEqual(run.cells, current.cells);
    coverage(run.cells);
  }
  for (const run of [first, initial, confirmation, ...diagnostics])
    assert.deepEqual(run.signals, current.signals);
  const result = {
    diagnostics: diagnostics.map((r) => verifyCuts(r)),
    held: [
      stills(first, path('release-cuts')),
      stills(initial, path('merge-1')),
      stills(confirmation, path('merge-3')),
    ],
    layers: {},
  };
  for (const [layer, frame] of [
    ['street', 254],
    ['signal', 308],
  ]) {
    const entry = data[layer];
    result.layers[layer] = occlusion(entry, api, layer, current.rows[frame]);
    for (const run of [current, confirmation, ...diagnostics]) accepted(run, entry.sample, frame);
  }
  // The exact gate remains binding on both complete replays. Keep
  // either rejected diagnostic only if its one changed pixel can
  // be fully reconstructed and all other transitions still match.
  const checkRest = (run, frame) => {
    const keep = (take) => take.cuts.filter((c) => c.frame !== frame && c.layer !== 'redraw');
    assert.deepEqual(keep(run), keep(current));
    assert.deepEqual(
      run.cuts.map((c) => [c.layer, c.frame]),
      current.cuts.map((c) => [c.layer, c.frame]),
    );
    for (const c of run.cuts.filter((c) => c.layer === 'redraw')) {
      assert.equal(c.change.changed, 0);
      assert.equal(c.repeat.changed, 0);
      assert.deepEqual(c.hashes, [c.hashes[0], c.hashes[0], c.hashes[0]]);
    }
  };
  if (api === 'webgpu' && first.cuts.find((c) => c.frame === 254).repeat.changed) {
    checkRest(first, 254);
    result.streetFailure = explainStreet(
      first,
      current,
      data.street.sample,
      viewPath('street', api, 'all'),
    );
  } else result.first = verifyCuts(first);
  if (api === 'webgpu' && at(initial).repeat.changed) {
    checkRest(initial, 308);
    const old = packed(join('docs/metrics/1.39.0-motion', 'withdrawn-signal.json.gz'));
    assert.deepEqual(at(initial), at(old.initial));
    assert.equal(old.sample.full.png, data.signal.sample.full.png);
    assert.equal(old.sample.bare.png, data.signal.sample.bare.png);
    result.signalFailure = explainRestore(initial, old.sample, viewPath('signal', api, 'all'));
  } else result.initial = verifyCuts(initial);
  return result;
}
