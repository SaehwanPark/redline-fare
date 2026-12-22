// Recheck the stored floor plan, seven poses and two independent controls.
// On the original program, forcing ties upward must recover the fixed image.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { backends, file } from './art-camera-views.mjs';
import { verifyOutside } from './art-pixel-changes.mjs';
import { captureRooms, marks, roomSheet } from './art-room-pixels.mjs';
import { roomReference } from './art-room-reference.mjs';
import { captureStreetRooms, streetRoomReference } from './art-street-rooms.mjs';
import { decode } from './art-skyline-mask.mjs';
import { packed, save } from './art-water-strikes.mjs';

const [version, ...args] = process.argv.slice(2);
assert(/^\d+\.\d+\.\d+$/.test(version));
const first = version === '1.37.0';
const preflight = args.at(-1) === '--preflight';
if (preflight) {
  args.pop();
  assert(args.length);
}
assert(!args.length || args.length === (first ? 2 : 1));
const archive = (v) => 'docs/metrics/' + v + '-rooms.json.gz';
const output = preflight && first ? join(args.at(-1), 'inspection') : 'docs/images/art/1.37.0';

function plan(keys, raw) {
  assert.equal(keys.length, 197 * 4);
  let ties = 0;
  for (const [value, stored] of keys) {
    assert(value >= 0 && value < 80000 && Math.fround(value) === value);
    const half = value % 1 === 0.5;
    if (half) ties++;
    else assert(Math.abs((value % 1) - 0.5) > 1 / 32);
    for (const offset of [-1 / 32, 1 / 32])
      assert.equal(
        Math.round(Math.fround(value + offset)),
        half && offset < 0 ? Math.floor(value) : Math.round(value),
      );
    if (raw) assert(Math.abs(stored - value) < 0.00001 && (stored % 1 === 0.5) === half);
    else assert.equal(stored, Math.round(value));
  }
  assert.equal(ties, 320);
}

// A control change on just one image contributes one pixel to the
// unthresholded difference count. Changes shared by both can cancel.
function extraPixels(upper, lower) {
  const edits = new Map(upper.map((row) => [row[0], row]));
  let count = upper.length;
  for (const row of lower) {
    const other = edits.get(row[0]);
    if (!other) count++;
    else {
      assert.deepEqual(other.slice(1, 4), row.slice(1, 4));
      if (row.slice(4).every((v, i) => v === other[i + 4])) count--;
    }
  }
  return count;
}

function validate(batch, original, raw) {
  const { manifest, views, cross } = batch;
  const { version: v, revision, zip } = manifest;
  if (raw) {
    assert.equal(v, '1.37.0');
    assert.equal(revision, '943fef18b12775be38e829de1407d57aefb4c11f');
    assert.equal(zip, 'ad4ee068a17a40f47e1b89a2fee1ca22b3faee83cfb7956cc8b976a681e9aa75');
  } else assert.equal(v, version);
  assert.equal(views.length, 2);
  assert.equal(cross.length, marks.length);
  const art = raw || preflight ? null : packed('docs/metrics/' + version + '-art.json.gz');
  if (art) assert.deepEqual(art.build, { version, revision, zip });
  for (const [j, view] of views.entries()) {
    const {
      id,
      walls,
      rows,
      responses: { files },
    } = view;
    assert.equal(id, 'old-city-' + backends[j]);
    assert.deepEqual(view.build, { version: v, revision, zip });
    assert.equal(view.chrome, original.views[0].chrome);
    assert.match(view.input, /^[0-9a-f]{64}$/);
    assert.equal(view.input, original.views[0].input);
    if (art) assert.equal(view.input, art.files[id].trace.state.input);
    assert('index.html' in files && Object.keys(files).some((k) => k.includes('vendor-rapier')));
    for (const [key, hash] of Object.entries(files)) assert.equal(hash, manifest.files[key].sha256);
    plan(walls, raw);
    assert.deepEqual(
      walls.map((p) => p[0]),
      original.views[0].walls.map((p) => p[0]),
    );
    assert.equal(rows.length, marks.length);
    for (const [i, row] of rows.entries()) {
      const ref = original.views[j].rows[i];
      const { tick, scale, calls, backend, delta, images, differences: d } = row;
      assert.equal(tick, 2 * marks[i] + 4);
      assert.equal(scale, 1);
      assert(calls > 0 && calls <= 100);
      assert.equal(backend.endsWith('WebGL2'), j === 1);
      for (const k of ['speed', 'pos', 'view', 'calls'])
        assert.deepEqual(row[k], original.views[0].rows[i][k]);
      assert.equal(delta.length, 4);
      assert(delta.every((x) => Number.isInteger(x) && x >= 0 && x <= 128));
      for (const name of ['lower', 'upper', 'wallsOnly', 'full', 'again'])
        assert.match(images[name], /^[0-9a-f]{64}$/);
      if (raw || first) {
        assert.equal(images.upper, ref.images.upper);
        assert.equal(images.lower, ref.images.lower);
      } else {
        const { upper, lower } = row.control;
        const { data } = decode(d.tie, 64);
        for (const key of ['upper', 'lower']) {
          // Background noise must be outside every pixel that responded to
          // the original control, including changes below the mask threshold.
          for (const [p, r, g, b] of row.control[key]) {
            for (const image of Object.values(reference[i][j]))
              assert.deepEqual([...image.subarray(3 * p, 3 * p + 3)], [r, g, b]);
          }
          verifyOutside(row.control[key], ([p]) => (data[p >> 3] & (1 << (p & 7))) !== 0);
          assert.equal(row.control[key].length === 0, images[key] === ref.images[key]);
        }
        const original = ref.differences.tie;
        assert.equal(d.tie.mask, original.mask);
        assert.equal(d.tie.peak, original.peak);
        assert.equal(d.tie.changed, original.changed + extraPixels(upper, lower));
      }
      assert(decode(d.tie, 64).count > 0 && images.lower !== images.upper);
      assert.equal(decode(d.repeat, 1).count, d.repeat.changed);
      assert(d.repeat.peak <= 1 && d.repeat.changed <= 128);
      assert.equal(d.repeat.changed === 0, images.full === images.again);
      const windows = decode(d.windows).count;
      const car = decode(d.car).count;
      if (raw && j === 0) {
        assert(windows > 0);
        if (marks[i] >= 180) assert(car > 0);
      } else {
        assert.equal(windows + car, 0);
        assert.equal(images.wallsOnly, images.upper);
        assert.equal(images.again, images.upper);
      }
    }
  }
}

function verify({ prev, current, shot }) {
  assert.equal(shot, file(output, 'windows.jpg'));
  validate(prev, prev, true);
  if (street) assert.deepEqual(street.basis.manifest, current.manifest);
  validate(current, street?.basis ?? prev, false);
  for (const [i, row] of current.cross.entries()) {
    const source = (street?.basis ?? prev).cross[i];
    const before = decode(prev.cross[i].actual, 64).count;
    const expected = decode(source.upper, 64).count;
    const after = decode(row.actual, 64).count;
    if (first) assert.deepEqual(row.upper, source.upper);
    else {
      const changed = current.views.reduce((sum, v) => sum + v.rows[i].control.upper.length, 0);
      assert.equal(row.upper.mask, source.upper.mask);
      assert.equal(row.upper.peak, source.upper.peak);
      assert(Math.abs(row.upper.changed - source.upper.changed) <= changed);
    }
    assert.equal(after, expected);
    assert.equal(row.actual.mask, row.upper.mask);
    assert(after < before);
    console.log(
      marks[i],
      before,
      after,
      prev.views[0].rows[i].differences.car.changed,
      current.views.map((v) => v.rows[i].differences.repeat.changed),
    );
  }
}

function collect() {
  if (!args.length) return archived;
  const dir = args.at(-1);
  const base = first ? { prev: captureRooms(args[0]), shot: roomSheet(args, output) } : {};
  return {
    ...base,
    street,
    current: captureRooms(dir, reference),
    replay: captureRooms(join(dir, 'recheck'), reference),
  };
}

const baseline = first ? undefined : packed(archive('1.37.0'));
const original = first ? undefined : roomReference(baseline.prev);
const archived = args.length ? undefined : packed(archive(version));
const street =
  version !== '1.39.0'
    ? undefined
    : archived
      ? archived.street
      : captureStreetRooms(args.at(-1), original);
if (version === '1.39.0') assert(street);
const reference = street ? streetRoomReference(street, baseline.prev, original) : original;
const runs = collect();
const data = first ? runs : { ...baseline, ...runs };
verify(data);
// Retain and verify both fresh browser processes, including first-draw noise.
assert.deepEqual(data.replay.manifest, data.current.manifest);
verify({ ...data, current: data.replay });
if (!first) {
  for (const [j, view] of data.current.views.entries()) {
    for (const [i, row] of view.rows.entries()) {
      const ref = (street?.basis ?? data.prev).views[j].rows[i].images;
      const controls = [row, data.replay.views[j].rows[i]];
      assert(
        controls.some(({ images }) => images.upper === ref.upper && images.lower === ref.lower),
        view.id + ' ' + row.tick + ' neither control pair reproduced exactly',
      );
    }
  }
}
if (args.length && !preflight) save(archive(version), runs);
