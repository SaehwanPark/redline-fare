// These side views include the whole street. Preserve every pixel and both
// colours of the shadow toggle inside each projected contact patch. Compare
// the rest of the scene against a fresh run of each unpacked ZIP.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { packed } from './art-water-strikes.mjs';
import { file, sha } from './art-camera-views.mjs';
import { differences, verifyOutside } from './art-pixel-changes.mjs';

function patchBounds({ pose, positions }, side) {
  const centre = new Vector3().fromArray(pose.car);
  const eye = new PerspectiveCamera(40, 16 / 9);
  eye.position
    .set(5.38 * side.sign, 0, 0)
    .applyQuaternion(new Quaternion().fromArray(pose.rotation))
    .add(centre);
  eye.position.y = 0.85;
  eye.lookAt(centre.x, 0.46, centre.z);
  eye.updateMatrixWorld();
  function project(point) {
    const p = new Vector3().fromArray(point).project(eye);
    return [(1 + p.x) * 640, (1 - p.y) * 360];
  }
  const bounds = positions.map(({ contact, corners }, i) => {
    assert.deepEqual(project(contact).map(Math.round), side.refs[i]);
    assert.equal(corners.length, 4);
    const points = corners.map(project);
    const x = points.map(([u]) => u),
      y = points.map(([, v]) => v);
    // Include a full pixel beyond all four sides for antialiasing.
    return [
      Math.floor(Math.min(...x)) - 1,
      Math.floor(Math.min(...y)) - 1,
      Math.ceil(Math.max(...x)) + 1,
      Math.ceil(Math.max(...y)) + 1,
    ];
  });
  return ([pixel]) => {
    const x = pixel % 1280,
      y = Math.floor(pixel / 1280);
    return bounds.some(([lo, top, hi, bot]) => x >= lo && x <= hi && y >= top && y <= bot);
  };
}

const digest = (rows) => sha(JSON.stringify(rows));
function checkSide(view, side, expected, other, paths, info) {
  assert.deepEqual(side.refs, expected.refs);
  assert.equal(side.sign, expected.sign);
  assert(side.peak >= 0 && side.peak < 8);
  const contains = patchBounds(view, side);
  const original = expected.changes.filter(contains);
  const outside = expected.changes.filter((row) => !contains(row));
  verifyOutside(outside, contains);
  if (paths) {
    assert.equal(side.sha, file(paths.path));
    // Reuse the archived original only after a lossless comparison.
    assert.deepEqual(side.changes.filter(contains), original);
    side.outside = side.changes.filter((row) => !contains(row));
    side.digest = digest(side.changes);
    delete side.changes;
    side.imageDiff = side.sha === other.sha ? [] : differences(paths.first, paths.path);
  }
  verifyOutside(side.outside, contains);
  const restored = [...original, ...side.outside].sort((a, b) => a[0] - b[0]);
  assert.equal(side.digest, digest(restored));
  verifyOutside(side.imageDiff, contains);
  assert.equal(side.imageDiff.length === 0, side.sha === other.sha);
  info.patchPixels += original.length;
  info.background += side.outside.length;
  info.different += side.imageDiff.length;
  info.views++;
}

export function startingWheels(data, current, dir) {
  const { manifest, pairs } = packed('docs/metrics/1.36.1-parked.json.gz').after;
  const runs = ['', 'parked0', 'parked1'];
  if (dir)
    data.parked = runs.map((name) =>
      pairs.map(({ key }) => packed(join(dir, name, 'parked', key + '.json.gz'))),
    );
  assert.equal(data.parked.length, runs.length);
  for (const [n, items] of data.parked.entries()) {
    const source = n === 1 ? manifest : current;
    const info = { views: 0, patchPixels: 0, background: 0, different: 0 };
    let contacts = 0,
      peak = 0;
    assert.equal(items.length, 16);
    for (const [i, item] of items.entries()) {
      const old = pairs[i];
      for (const key of ['seed', 'chrome', 'key']) assert.equal(item[key], old[key]);
      for (const key of ['version', 'revision', 'zip']) assert.equal(item[key], source[key]);
      const files = item.responses.files;
      assert('index.html' in files && Object.keys(files).some((k) => k.includes('vendor-rapier')));
      for (const [key, hash] of Object.entries(files)) assert.equal(hash, source.files[key].sha256);
      assert.equal(item.frames.length, 2);
      for (const [j, f] of item.frames.entries()) {
        const reference = old.frames[j];
        const base = item.key + '-' + f.view;
        if (dir) assert.equal(f.image, file(dir, runs[n], 'parked', base + '.png'));
        for (const key of ['view', 'physics', 'render', 'pose', 'positions'])
          assert.deepEqual(f[key], reference[key]);
        assert.equal(f.positions.length, 4);
        for (const p of f.positions) {
          contacts++;
          peak = Math.max(peak, 1000 * Math.abs(p.lowest));
        }
        assert.equal(f.sides.length, 2);
        for (const [k, side] of f.sides.entries()) {
          const suffix = base + '-' + side.sign + '.png';
          const paths = dir && {
            first: join(dir, 'parked', suffix),
            path: join(dir, runs[n], 'parked', suffix),
          };
          checkSide(f, side, reference.sides[k], data.parked[0][i].frames[j].sides[k], paths, info);
        }
      }
    }
    assert.equal(contacts, 128);
    assert.equal(info.views, 64);
    assert(info.patchPixels > 0 && peak < 2);
    console.log(source.version, 'title and start', contacts, peak, info);
  }
}
