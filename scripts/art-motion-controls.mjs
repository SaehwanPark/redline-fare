// The cut runs operate the same packaged game with the same input. The
// additional draws don't advance its clock and are never used in the movie.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { file, read, sha } from './art-camera-views.mjs';
import { packed } from './art-water-strikes.mjs';
import { checkExposure } from './art-motion-frames.mjs';
import { verifyCuts, coverage } from './art-motion-cuts.mjs';
import { stills } from './art-motion-hold.mjs';
import { collectSignal, reviewSignal } from './art-motion-signal.mjs';
import { sampleSpill, verifySpill } from './art-motion-spill.mjs';

const hash = (rows) => sha(JSON.stringify(rows));
const city = (id) => id === 'merge' || id === 'old-city';
const source = (root, folder, v, api, id) => join(root, folder, v, api, id);
const beforeLight = 'a46d8cee26e8bdc39451d763c8bf703867a3daae23d8858bfb6620204d5adad0';
export function collectControls(root, api, id) {
  function control(folder, v = '1.39.0') {
    const dir = source(root, folder, v, api, id);
    const path = join(dir, 'scan.json.gz');
    const { rows, audio, hashes, held, ...record } = packed(path);
    assert(hashes.length > 0 && held.length === 0);
    return { ...record, raw: file(path), digest: hash(rows), events: audio.events };
  }
  const result = {
    previous: control(city(id) ? 'signals-before' : 'cuts', '1.38.0'),
    now: control(id === 'merge' ? 'merge-2' : 'release-cuts'),
  };
  if (id === 'merge')
    result.signal = collectSignal((name) => source(root, name, '1.39.0', api, id), api, control);
  if (id === 'old-city') {
    const pair = (a, b) => ({
      reference: read(root, a + '/candidate.json'),
      previous: control(a),
      now: control(b),
      scenes: sampleSpill([a, b].map((folder) => source(root, folder, '1.39.0', api, id))),
    });
    result.curb = {
      held: control('held'),
      interim: read(root, 'spill-after/candidate.json'),
      trial: pair('spill-before', 'spill-after'),
      release: pair('spill-reference', 'spill-final'),
    };
  }
  return result;
}

export function reviewControls(data, shots, refs, root) {
  const { previous, now, curb } = data;
  const { id, backend: api } = now;
  function replay(sample, film, ref) {
    const { rows } = film;
    assert.equal(sample.digest, hash(rows), 'Control clock drift');
    assert.match(sample.raw, /^[0-9a-f]{64}$/);
    assert.equal(sample.input, film.input);
    assert.equal(sample.trajectory, film.trajectory);
    assert.deepEqual(sample.events, film.audio.events);
    const measured = { ...sample, rows };
    checkExposure(measured, id, api, ref);
    return measured;
  }
  const older = replay(previous, shots.prior, refs.prior);
  const current = replay(now, shots.final, refs.final);
  const result = {
    previous: verifyCuts(older, true),
    now: verifyCuts(current),
  };
  const folder = (name) => root && source(root, name, '1.39.0', api, id);
  if (id === 'merge') {
    result.cells = coverage(now.cells);
    result.signal = reviewSignal(
      data.signal,
      current,
      (run) => replay(run, shots.final, refs.final),
      folder,
    );
  } else assert.equal(data.signal, undefined);
  if (city(id)) result.held = stills(current, folder(id === 'merge' ? 'merge-2' : 'release-cuts'));
  if (id !== 'old-city') {
    assert.equal(curb, undefined);
    return result;
  }
  // Test the spill twice. Each pair keeps the asphalt implementation
  // unchanged. The first fix passed the spill test but changed a tyre
  // pixel, so it is ineligible as the final driving build.
  const { trial, interim, release } = curb;
  assert.equal(trial.reference.zip, beforeLight);
  assert.equal(trial.reference.revision, 'dbdb57a8aff94ba023d43c6407e60e60489192af');
  assert.equal(interim.zip, '42cac47fc388fa3edc8c1ad946ad0c340d34267a40aef7ba1cdf57bd853b184e');
  assert.equal(interim.revision, '2939745d78ef65a4539d8242046b878920e7f8f7');
  assert.equal(
    release.reference.zip,
    '1a5ccb16850ed09181b860f119245a826551fc105cba97a4b0c353d9cf609bf8',
  );
  assert.equal(release.reference.revision, '4096a3a82c8c66c04654e7b172deff19e22cf6e2');
  const path = folder;
  const sample = (run, manifest) => replay(run, shots.final, { ...refs.final, manifest });
  function compare(pair, manifest, a, b) {
    return {
      previous: stills(sample(pair.previous, pair.reference), path(a), true, true),
      now: stills(sample(pair.now, manifest), path(b), true),
      scenes: verifySpill(pair.scenes),
    };
  }
  result.light = {
    observed: stills(sample(curb.held, trial.reference), path('held'), false, true),
    trial: compare(trial, interim, 'spill-before', 'spill-after'),
    release: compare(release, refs.final.manifest, 'spill-reference', 'spill-final'),
  };
  return result;
}
