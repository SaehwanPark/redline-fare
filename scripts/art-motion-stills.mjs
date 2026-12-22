// Retain the failed development frame from the withdrawn build. The
// release has three independent surveys with the full ZIP gate on each.
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { read, file, sha } from './art-camera-views.mjs';
import { packed, save } from './art-water-strikes.mjs';
import { keys, delta, readZip, stable, verifyZip } from './art-zip-replay.mjs';
import { frame } from './art-sheets.mjs';
import { differences, verifyOutside } from './art-pixel-changes.mjs';
import { stationaryFrames, stationaryRows } from './art-motion-karussell.mjs';
import { rgba } from './art-motion-hold.mjs';

const version = '1.39.0';
const archive = 'docs/metrics/1.39.0-motion';
const images = 'docs/images/art/1.39.0';
const proof = join(archive, 'registrations.json.gz');
const firstImage = join(images, 'probes', 'withdrawn-first-S4-webgpu.png');
const previousImage = join(images, 'probes', 'withdrawn-S4-webgpu.png');
const acceptedImage = join(images, 'S4-webgpu.png');
const canvas = join(images, 'probes', 'S4-canvas.png');
const root = argv[2];
const accepted = packed('docs/metrics/1.39.0-release-views.json.gz').after;
const target = 'S4-webgpu';

function inspect(path, receiver) {
  const name = join(path, target);
  return {
    png: file(name + '.png'),
    trace: read(name + '.trace.json'),
    held: read(name + '.hold.json'),
    receiver: receiver ? read(name + '.receiver.json') : undefined,
  };
}

function acquire() {
  const folders = [root, join(root, 'verification-1'), join(root, 'verification-2')];
  const [control, initial, repeated] = folders.map(readZip);
  // An omitted optional layer probe has no representation in JSON.
  for (const { main } of Object.values(control.rows)) {
    if (main.revisit === undefined) delete main.revisit;
  }
  assert.deepEqual(control, accepted);
  mkdirSync(archive, { recursive: true });
  const cross = {};
  for (const key of keys) {
    const variants = new Map();
    for (const dir of folders) {
      for (const suffix of ['', 'production-views', 'production-repeat']) {
        const filename = join(dir, suffix, key + '.png');
        variants.set(file(filename), filename);
      }
    }
    cross[key] = [];
    const files = [...variants.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    for (const [index, [a, src]] of files.entries()) {
      for (const [b, dest] of files.slice(index + 1)) {
        cross[key].push({ a, b, changes: differences(src, dest) });
      }
    }
  }
  const held = [];
  for (const [group, n] of [
    ['source-held', 6],
    ['receiver', 2],
  ]) {
    for (let i = 1; i <= n; i++)
      held.push(inspect(join(root, group, String(i)), group === 'receiver'));
  }
  const raw = [];
  for (let i = 1; i <= 8; i++) {
    const path = join(root, 'source-rgba', String(i));
    const capture = inspect(path, false);
    const source = join(path, target + '.canvas.png');
    assert.equal(sha(rgba(source, file(source))), capture.held.hashes[0]);
    if (i === 1) copyFileSync(source, canvas);
    raw.push(capture);
  }
  return { initial, repeated, cross, held, raw, canvas: file(canvas) };
}

function checkRuns({ initial, repeated, cross }, reference, withdrawn = false) {
  verifyZip(reference, version);
  verifyZip(repeated, version);
  if (!withdrawn) verifyZip(initial, version);
  for (const run of [initial, repeated]) assert.deepEqual(run.manifest, reference.manifest);
  for (const key of keys) {
    const row = reference.rows[key];
    const variants = new Set();
    for (const run of [initial, reference, repeated]) {
      const { main, trace, result, sight, png } = run.rows[key];
      assert.deepEqual(trace, row.trace);
      assert.deepEqual(result, row.result);
      assert.deepEqual(sight, row.sight);
      if (!withdrawn || run !== initial) variants.add(png);
      for (const capture of main.passes) variants.add(capture.png);
      assert(stable(main.repeat));
      if (!withdrawn || run !== initial || key !== target)
        assert(stable(main.first) && stable(main.second));
    }
    const ids = [...variants].sort();
    const pairs = ids.flatMap((a, i) => ids.slice(i + 1).map((b) => [a, b]));
    assert.deepEqual(
      cross[key].map(({ a, b }) => [a, b]),
      pairs,
    );
    for (const { changes } of cross[key]) {
      assert(changes.length > 0);
      verifyOutside(changes);
    }
  }
}

function checkFirst({ initial }) {
  const { png, main } = initial.rows[target];
  assert.equal(png, file(firstImage));
  const recorded = file(previousImage);
  for (const pass of main.passes) assert.equal(pass.png, recorded);
  const a = frame(firstImage, 'null'),
    b = frame(previousImage, 'null');
  const stats = delta(a, b);
  assert.deepEqual(stats, main.first);
  assert.deepEqual(stats, main.second);
  // A rejected attempt must still be rejected by the original validator.
  assert.throws(() => verifyZip(initial, version), /S4-webgpu.*"peak":2/);
  assert.deepEqual(stats, { changed: 28, peak: 2, beyond: 1, maxX: 1275, maxY: 631 });
  console.log('Withdrawn S4 pass', stats);
}

function checkHeld({ held, initial, repeated, cross, raw, ...data }, reference, image) {
  assert.equal(held.length, 8);
  // Require each starting PNG to coincide with an actual ZIP exposure.
  // All six exposures are already pairwise checked above. The pixel in
  // the failed S4 frame must remain identical in every single variant.
  const hashes = new Set(
    [reference, initial, repeated].flatMap((run) =>
      run.rows[target].main.passes.map((pass) => pass.png),
    ),
  );
  assert(hashes.has(file(image)));
  for (const { changes } of cross[target])
    for (const [pixel] of changes) assert.notEqual(pixel, 631 * 1280 + 1275);
  const current = image === acceptedImage;
  const valid = current
    ? stationaryFrames(rgba(canvas, data.canvas), cross[target], hashes)
    : new Map();
  let differences = 0;
  for (const [i, run] of held.entries()) {
    assert.deepEqual(run.trace, reference.rows[target].trace);
    assert(hashes.has(run.png));
    assert.equal(run.held.hashes, undefined);
    differences += stationaryRows(run.held, valid);
    if (i < 6) assert.equal(run.receiver, undefined);
    else {
      const { x, y, full, restored, noSurface, noSunShadow, noDecal } = run.receiver;
      assert.deepEqual([x, y], [1275, 631]);
      const offset = 3 * (y * run.held.width + x);
      assert.deepEqual(full, [...frame(image, 'null').subarray(offset, offset + 3), 255]);
      assert.deepEqual(full, restored);
      assert.deepEqual(full, noDecal);
      assert.notDeepEqual(full, noSurface);
      assert.notDeepEqual(full, noSunShadow);
    }
  }
  assert.deepEqual(held[6].receiver, held[7].receiver);
  console.log('Changed luminance in 960 redraws', differences, held[7].receiver);
  if (!current) return;
  assert.equal(raw.length, 8);
  let changed = 0;
  for (const run of raw) {
    assert.deepEqual(run.trace, reference.rows[target].trace);
    assert(hashes.has(run.png));
    assert(Array.isArray(run.held.hashes));
    changed += stationaryRows(run.held, valid);
  }
  console.log('Changed RGBA in 960 redraws', changed);
}

const { approved: prior, runs } = packed(join(archive, 'withdrawn-S4.json.gz'));
assert.equal(
  prior.manifest.zip,
  '42cac47fc388fa3edc8c1ad946ad0c340d34267a40aef7ba1cdf57bd853b184e',
);
assert.notEqual(accepted.manifest.zip, prior.manifest.zip);
checkRuns(runs, prior, true);
checkFirst(runs);
checkHeld(runs, prior, previousImage);
const data = root ? acquire() : packed(proof);
checkRuns(data, accepted);
checkHeld(data, accepted, acceptedImage);
if (root) save(proof, data);
