// Compare the two released views with the street shown, then with just
// the 17 controlled meshes hidden. A street change must be above both
// the tyre patches and the entire lower half of the frame.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { file, sha } from './art-camera-views.mjs';
import { packed } from './art-water-strikes.mjs';
import { differences, verifyOutside } from './art-pixel-changes.mjs';

import { signing } from './art-tyre-lettering.mjs';
const digest = (rows) => sha(JSON.stringify(rows));

function verifyPixels(rows, contains, street) {
  let last = -1;
  for (const row of rows) {
    const [p, r, g, b, x, y, z] = row;
    assert(Number.isInteger(p) && p > last && p < 1280 * 720);
    if (street) assert(p < 1280 * 360, 'Street change at tyre height');
    assert.equal(contains(row), !street);
    assert.equal(row.length, 7);
    assert(row.slice(1).every((v) => Number.isInteger(v) && v >= 0 && v <= 255));
    assert(r !== x || g !== y || b !== z);
    last = p;
  }
}

export function verifyStreetBackground(rows, contains) {
  verifyPixels(rows, contains, true);
}

function inspectToggle(sides, contains, source) {
  const [first, next] = sides;
  if (source) {
    first.patch = first.changes.filter(contains);
    assert.deepEqual(next.changes.filter(contains), first.patch);
  }
  assert(first.patch.length > 0);
  verifyPixels(first.patch, contains, false);
  for (const side of sides) {
    if (source) {
      side.outside = side.changes.filter((c) => !contains(c));
      side.digest = digest(side.changes);
      delete side.changes;
    }
    verifyOutside(side.outside, contains);
    const rows = [...first.patch, ...side.outside].sort((a, b) => a[0] - b[0]);
    assert.equal(digest(rows), side.digest);
  }
}

function compareFrame({ dir, data, key, suffix, poses, sides, index, contains, paths }) {
  const [before, now] = sides;
  // Use the accepted 1.38.0 PNG, not a later redraw. Its bytes were
  // checked separately against the original 1.37.0 skyline control.
  const visible = [data.baseline[index], data.current[index]];
  const [first, second] = visible;
  if (dir) {
    const live = ['parkedPrior', ''].map((p) => join(dir, p, 'parked', suffix));
    const hidden = paths.map((p) => join(dir, p, 'parked-isolated', suffix));
    for (const [i, s] of sides.entries()) {
      assert.equal(file(live[i]), visible[i].sha);
      assert.equal(file(hidden[i]), s.sha);
      assert.equal(file(dir, paths[i], 'parked-isolated', key + '.png'), poses[i].image);
    }
    now.visible = first.sha === second.sha ? [] : differences(...live);
    now.hidden = before.sha === now.sha ? [] : differences(...hidden);
  }
  assert.equal(now.visible.length === 0, first.sha === second.sha);
  assert.equal(now.hidden.length === 0, before.sha === now.sha);
  verifyStreetBackground(now.visible, contains);
  verifyOutside(now.hidden, contains);
  inspectToggle(sides, contains, dir);
}

export function compareStreetTyres(data, manifests, dir, bounds) {
  replayPair(data, manifests, dir, bounds, 1);
  replayPair(data, manifests, dir, bounds, 2);
  signing(data, dir);
}

function replayPair(data, manifests, dir, bounds, pass) {
  const field = pass === 1 ? 'isolated' : 'confirmed';
  const paths = manifests.map(({ version }) => join('tyre-check', String(pass), version));
  const baseline = packed('docs/metrics/1.38.0-release-surfaces.json.gz').parked[0];
  const current = data.parked[0];
  if (dir)
    data[field] = paths.map((p) =>
      baseline.map(({ key }) => packed(join(dir, p, 'parked-isolated', key + '.json.gz'))),
    );
  assert.deepEqual(
    data[field].map((rows) => rows.length),
    [16, 16],
  );
  const stats = { images: 0, street: 0, hidden: 0, contacts: 0 };
  for (const [i, old] of baseline.entries()) {
    const items = data[field].map((a) => a[i]);
    for (const [n, item] of items.entries()) {
      for (const k of ['seed', 'chrome', 'key']) assert.equal(item[k], old[k]);
      for (const k of ['version', 'revision', 'zip']) assert.equal(item[k], manifests[n][k]);
      const full = n ? current[i] : data.parked[4][i];
      assert.deepEqual(item.responses.files, full.responses.files);
      assert.equal(item.frames.length, 2);
    }
    for (const [j, reference] of old.frames.entries()) {
      const poses = items.map((item) => item.frames[j]);
      for (const f of poses) {
        for (const k of ['view', 'physics', 'render', 'pose', 'positions'])
          assert.deepEqual(f[k], reference[k]);
        assert.equal(f.sides.length, 2);
      }
      for (const [index, side] of reference.sides.entries()) {
        const sides = poses.map((f) => f.sides[index]);
        for (const s of sides) {
          assert.equal(s.sign, side.sign);
          assert.deepEqual(s.refs, side.refs);
          assert(s.peak >= 0 && s.peak < 8);
        }
        const key = old.key + '-' + reference.view;
        const suffix = key + '-' + side.sign + '.png';
        const contains = bounds(reference, side);
        compareFrame({
          dir,
          paths,
          data: { baseline: reference.sides, current: current[i].frames[j].sides },
          key,
          suffix,
          poses,
          sides,
          index,
          contains,
        });
        stats.images++;
        stats.street += sides[1].visible.length;
        stats.hidden += sides[1].hidden.length;
        stats.contacts += sides[0].patch.length;
      }
    }
  }
  assert(stats.images === 64 && stats.street > 0 && stats.contacts > 0);
  console.log('Parked car street control', stats);
}
