import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { env } from 'node:process';
import { packed } from './art-water-strikes.mjs';
import { continuity } from './art-reel-media.mjs';
import { checkMedia } from './art-motion-media.mjs';
import { inspectFrames } from './art-motion-frames.mjs';
import { verifyCuts, coverage } from './art-motion-cuts.mjs';
import { checkHold } from './art-motion-hold.mjs';
import { stationaryFrames, stationaryRows } from './art-motion-karussell.mjs';
import { explainStreet, viewPath } from './art-motion-quay.mjs';
import { explainRestore } from './art-motion-signal.mjs';
import { streetCost } from './art-motion-cost.mjs';
import { audioCues } from './art-motion-audio.mjs';
import { verifyStreetBackground } from './art-tyre-streets.mjs';
import { signing } from './art-tyre-lettering.mjs';
import { sha } from './art-camera-views.mjs';

const dest = 'docs/metrics/1.39.0-motion';

test('a frozen view only accepts entire RGBA frames proven by independent ZIP exposures', () => {
  const pixels = new Uint8Array(1280 * 720 * 4);
  const index = 605 * 1280 + 585;
  const change = [index, 235, 7, 34, 235, 8, 34];
  const exposures = new Set(['a', 'b']);
  const pair = (row) => [{ a: 'a', b: 'b', changes: [row] }];
  pixels.set([0, 0, 54, 255], 4);
  pixels.set([235, 7, 34, 255], index * 4);
  const valid = stationaryFrames(pixels, pair(change), exposures);
  const first = sha(pixels);
  pixels[index * 4 + 1]++;
  const next = sha(pixels);
  const run = {
    width: 1280,
    height: 720,
    backend: 'WebGPU',
    rows: Array.from({ length: 120 }, (_, i) => ({ index: i, ...valid.get(first) })),
    hashes: [first, ...Array(120).fill(next)],
  };
  assert.equal(stationaryRows(run, valid), 120);
  run.rows[0].sum = 0;
  assert.throws(() => stationaryRows(run, valid));
  run.rows[0].sum = run.rows[0].peak;
  // An equal-luma RGB change at a second coordinate must fail.
  pixels.set([19, 0, 0, 255], 4);
  run.hashes[45] = sha(pixels);
  assert.throws(() => stationaryRows(run, valid), /Unknown stationary frame/);
  assert.throws(() => stationaryFrames(pixels, pair(change), new Set(['a'])));
  assert.throws(() =>
    stationaryFrames(pixels, pair([631 * 1280 + 1275, ...change.slice(1)]), exposures),
  );
});
function prior(id, type = 'scan') {
  return packed(
    env.REDLINE_REEL_ROOT
      ? join(env.REDLINE_REEL_ROOT, 'final/1.38.0/webgpu', id, type + '.json.gz')
      : join(dest, '1.38.0/webgpu', id + '-' + type + '.json.gz'),
  );
}
function current(id) {
  if (env.REDLINE_REEL_ROOT)
    return packed(
      join(
        env.REDLINE_REEL_ROOT,
        id === 'merge' ? 'merge-2' : 'release-cuts',
        '1.39.0/webgpu',
        id,
        'scan.json.gz',
      ),
    );
  const { now } = packed(join(dest, id + '-webgpu-controls.json.gz'));
  return { ...now, rows: packed(join(dest, '1.39.0/webgpu', id + '-scan.json.gz')).rows };
}

test('a lamp change by the rear tyre fails even when the shadow toggle misses it', () => {
  // WebGL2, fr_grand title, camera +1. Both 2939745 captures differ
  // from bffd063 at (359, 467), outside the changing shadow pixels.
  const rejected = [467 * 1280 + 359, 13, 6, 4, 25, 13, 6];
  const outside = () => false;
  const upper = [359 * 1280 + 359, ...rejected.slice(1)];
  verifyStreetBackground([upper], outside);
  assert.throws(() => verifyStreetBackground([upper, rejected], outside), /tyre height/);
  assert.throws(() => verifyStreetBackground([[360 * 1280, ...rejected.slice(1)]], outside));
  assert.throws(() => verifyStreetBackground([upper], () => true));
});

test('the rejected southern climb fails and the replacement must still follow the road', () => {
  assert.throws(() => inspectFrames(prior('S6'), false), /Road shadow step/);
  const take = current('S6');
  inspectFrames(take, false);
  take.rows[565].shadow[1] += 0.03;
  assert.throws(() => inspectFrames(take, false), /Road shadow step/);
});
test('a shifted wheel patch, unsnapped sun and camera cut cannot pass as normal motion', () => {
  const take = current('S3');
  const r = take.rows[100];
  for (const [obj, key, value] of [
    [r.wheels[0], 'gap', 0.005],
    [r.wheels[0], 'shade', 0.005],
    [r.sun, 0, r.sun[0] + 0.1],
    [r.camera, 2, r.camera[2] + 1.5],
    [r, 'scale', 0.8],
  ]) {
    const original = obj[key];
    obj[key] = value;
    assert.throws(() => inspectFrames(take, false));
    obj[key] = original;
  }
  inspectFrames(take, false);
});
test('a missing signal or street layer makes the cut proof incomplete', () => {
  const take = current('merge');
  verifyCuts(take);
  const { cuts } = take;
  take.cuts = cuts.filter((c) => c.layer !== 'signals');
  assert.throws(() => verifyCuts(take));
  take.cuts = cuts;
  cuts.find((c) => c.layer === 'street').street.pop();
  assert.throws(() => verifyCuts(take));
  coverage(take.cells);
  take.cells[0].cells[0][1] = -1;
  assert.throws(() => coverage(take));
});
test('the first tyre rejection must still match its PNG and every independent control', () => {
  const data = packed('docs/metrics/1.39.0-release-surfaces.json.gz');
  const { lettering } = data;
  const { original, rejected, probes } = lettering;
  const refresh = () => {
    lettering.digest = sha(JSON.stringify([original, rejected, probes]));
  };
  signing(data);
  const pass = probes[1].pop();
  refresh();
  assert.throws(() => signing(data), assert.AssertionError);
  probes[1].push(pass);
  pass.uncovered = pass.bare;
  refresh();
  assert.throws(() => signing(data), assert.AssertionError);
  pass.uncovered = probes[0][0].uncovered;
  rejected.changes[0][1] ^= 1;
  refresh();
  assert.throws(() => signing(data), assert.AssertionError);
});

test('stationary pixel changes and unrelated geometry cannot be attributed to lamp falloff', () => {
  const shot = current('merge');
  const view = shot.cuts.find((v) => v.full);
  const check = () => checkHold(view.full, shot.rows[view.frame], 24);
  check();
  view.full.data[1].hash[0] ^= 1;
  view.full.data[1].changes = [[44, 0xff000000, 0xffffffff]];
  assert.throws(check, /Visible change/);
  const cost = (triangles) => ({ calls: 83, triangles });
  const stage = (n) => ({
    full: cost(n),
    bare: { calls: 55, triangles: 501000 },
    restored: cost(n),
  });
  const set = [stage(800000), stage(860000), stage(860000)];
  const compare = () => streetCost(set, cost(800000), cost(860000));
  assert.equal(compare(), 60000);
  set[1].bare.triangles++;
  set[2].bare.triangles++;
  assert.throws(compare);
});
test('the original one-code change is reproducible even with all signals hidden', () => {
  const { initial, sample } = packed(join(dest, 'withdrawn-signal.json.gz'));
  assert.equal(initial.build, '5f0326d6620c32aefb7c43467ce566b41730f735bcb9ee2d6f61d93346b998f8');
  rejectAlteredRestore(initial, sample, 'docs/images/art/1.39.0/probes/withdrawn-signal.png');
});

test('the first street and signal comparisons must reproduce their precise RGBA evidence', () => {
  const root = env.REDLINE_REEL_ROOT;
  const archived = root ? undefined : packed(join(dest, 'merge-webgpu-controls.json.gz')).signal;
  const pass = current('merge');
  const get = (group, key) => join(root, group, '1.39.0/webgpu/merge', key);
  const read = (group, name) =>
    root ? packed(get(group, 'scan.json.gz')) : { ...archived[name], rows: pass.rows };
  const signal = read('merge-1', 'initial');
  if (signal.cuts.find((row) => row.frame === 308).repeat.changed) {
    const old = packed(join(dest, 'withdrawn-signal.json.gz'));
    rejectAlteredRestore(
      signal,
      old.sample,
      root ? get('signal', 'all-308.png') : viewPath('signal', 'webgpu', 'all'),
    );
  } else verifyCuts(signal);

  const first = read('release-cuts', 'first');
  const street = first.cuts.find((c) => c.frame === 254);
  if (street.repeat.changed) {
    const image = root ? get('street', 'all-254.png') : viewPath('street', 'webgpu', 'all');
    const sample = root ? packed(get('street', 'street.json.gz')) : archived.street.sample;
    const test = () => explainStreet(first, pass, sample, image);
    assert.equal(test().pixel, street.repeat.first);
    street.street[7].sha[0] ^= 1;
    assert.throws(test);
    street.street[7].sha[0] ^= 1;
    street.hashes[0][0] ^= 1;
    assert.throws(test);
  } else verifyCuts(first);
});

function rejectAlteredRestore(initial, sample, image) {
  const trigger = initial.cuts.find((cut) => cut.frame === 308 && cut.layer === 'signals');
  const check = () => explainRestore(initial, sample, image);
  assert.equal(check().pixel, trigger.repeat.first);
  trigger.hashes[2][0] ^= 1;
  assert.throws(check);
  trigger.hashes[2][0] ^= 1;
  for (const row of sample.bare.data) row.changes = [];
  assert.throws(check);
}

test('missing or duplicated packets, repeated frames and a late map fail', () => {
  const p = [0, 1, 2].map((i) => ({ pts: i * 1000, duration: 1000 }));
  continuity(p, 0, 1000, 3);
  assert.throws(() => continuity(p.slice(1), 0, 1000, 3));
  assert.throws(() => continuity([p[0], p[0], p[2]], 0, 1000, 3));
  const r = prior('merge'),
    m = prior('merge', 'report');
  checkMedia(r, m);
  const first = r.hashes[1];
  r.hashes[1] = r.hashes[0];
  assert.throws(() => checkMedia(r, m), /Duplicate exposure/);
  r.hashes[1] = first;
  r.maps[1].digest = r.maps[2].digest = r.maps[0].digest;
  assert.throws(() => checkMedia(r, m), /Stale minimap/);
});
test('a late impact, dropped tyre voice and a shifted decoded mix fail independently', () => {
  const rail = prior('rail'),
    track = prior('rail', 'report').mix;
  audioCues(rail, track, false);
  rail.audio.samples[460][5][2] = 512;
  assert.throws(() => audioCues(rail, track, false), /collision voice/);
  const r = prior('S4'),
    mix = prior('S4', 'report').mix;
  const { starts } = audioCues(r, mix, false);
  const i = starts[0][0][0];
  const index = r.audio.samples[i][2];
  r.audio.samples[i][2] = [0, 0, -1];
  assert.throws(() => audioCues(r, mix, false), /Missing tyre voice/);
  r.audio.samples[i][2] = index;
  mix.offsets[0].lag = 1;
  assert.throws(() => audioCues(r, mix, false), /AAC offset/);
});
