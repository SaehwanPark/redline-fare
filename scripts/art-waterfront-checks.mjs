import { archivePath } from './archive-path.mjs';
import { readJourneys, checkJourneys, checkFareReplay } from './art-journeys.mjs';
import { hash, packed, save, strikes } from './art-water-strikes.mjs';
import { streets, stills, checkViews } from './art-water-views.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const [version, dir, original, red, uncorrected, invalid, previous, priorWater] =
  process.argv.slice(2);
const first = version === '1.31.0';
assert(first || ['1.31.1', '1.32.0', '1.32.1', '1.38.0', '1.39.0'].includes(version));
const metrics = (v) => join('docs', 'metrics', v + '-waterfront.json.gz');
const read = (root, file) => JSON.parse(readFileSync(join(root, file + '.json'), 'utf8'));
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
  assert.equal(build.zip, hash(archivePath(version)));
  const opening = first
    ? {
        reference: streets(red, 'controlled'),
        keyboard: streets(red),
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
checkViews(base, data);
checkDrives(base.opening.drives, drives, build.revision);
checkJourneys(journeys, build.revision);
if (['1.38.0', '1.39.0'].includes(version))
  checkFareReplay(journeys, packed('docs/metrics/1.33.0-curb-drives.json.gz'));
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
  if (first) stills(version, dir, red, previous, priorWater);
  save(metrics(version), data);
}
console.log(version, build.revision, '120 crossings, 200 stills, 14528 strikes verified');
