import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

export const packed = (f) => JSON.parse(gunzipSync(readFileSync(f)));
export const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
export function save(file, data) {
  writeFileSync(file, gzipSync(JSON.stringify(data), { level: 9 }));
}

const first = '1.31.0';
const batches = ['water-contacts', 'water-stress'];
const prior = '97b0cd27cef61d5b8af57a5cddc74bc6f15b308b';
const clear = Array.from({ length: 4 }, () => [false, 'asphalt', 0, 0, 0, 0.4]);

function validate(run, stress) {
  const { rows, points, seed } = run;
  const speeds = stress ? [12, 26, 48, 68] : [6, 34, 55];
  const angles = stress ? [-0.54, -0.16, 0, 0.16, 0.54] : [-0.45, 0, 0.45];
  const faces = new Map(points.map((p) => [p.name, p.faces]));
  assert.equal(seed, 20261219);
  assert.equal(faces.size, 96);
  assert.equal(points.filter((p) => p.faces.length === 2).length, 44);
  assert.equal(rows.length, stress ? 9728 : 4800);
  const cases = new Set(),
    cars = new Set();
  let penetration = -Infinity,
    reach = Infinity,
    error = 0;
  for (const r of rows) {
    const { car, name, speed, angle, start, before, hit, after, contact } = r;
    const target = faces.get(name);
    assert(speeds.includes(speed) && (target.length === 2 ? [0] : angles).includes(angle));
    cases.add([car, name, speed, angle].join('/'));
    cars.add(car);
    assert.equal(start.tick, 0);
    assert.equal(start.speed, 0);
    assert.deepEqual(start.wheels, clear);
    assert.equal(hit.tick, before.tick + 1);
    assert.equal(after.tick, hit.tick + 36);
    assert(hit.impulse > 0 && after.speed < speed * 3.6);
    assert(target.some((w) => w.id === contact.id) && !r.overWater);
    assert(
      Number.isFinite(r.depth) && Number.isFinite(r.approach) && Number.isFinite(contact.error),
    );
    assert(
      contact.error >= 0 && contact.error <= 0.002 && r.depth <= 0.002 && r.approach >= -0.002,
    );
    assert(r.deepest > 0 && r.deepest <= after.tick);
    penetration = Math.max(penetration, r.depth);
    reach = Math.min(reach, r.approach);
    error = Math.max(error, contact.error);
    for (const frame of [before, hit, after]) {
      assert.equal(frame.wheels.length, 4);
      assert([frame.speed, frame.pitch, frame.roll, frame.omega.y].every(Number.isFinite));
    }
  }
  assert.equal(cases.size, rows.length);
  assert.equal(cars.size, 8);
  console.log(
    cases.size,
    'max overlap / contact error / min projected reach in mm',
    ...[penetration, error, reach].map((x) => (1000 * x).toFixed(4)),
  );
}

// The old start-of-run wheel readout was stale. Compare each initial pose,
// speed and direction directly, keeping all prior failures reproducible.
function compare(old, run, stress) {
  assert.equal(old.revision, prior);
  assert.deepEqual(old.points, run.points);
  assert.equal(old.seed, run.seed);
  assert.equal(old.rows.length, run.rows.length);
  const failed = [];
  const depths = [];
  for (const [i, r] of old.rows.entries()) {
    const candidate = run.rows[i];
    for (const key of ['car', 'name', 'speed', 'angle']) assert.equal(r[key], candidate[key]);
    assert.deepEqual({ ...r.start, wheels: clear }, candidate.start);
    assert(r.hit && !r.overWater);
    depths.push(r.depth);
    if (r.depth > 0.002 || r.approach < -0.002)
      failed.push({ i, deepest: r.deepest, hit: r.hit.tick, approach: r.approach });
  }
  assert.equal(failed.length, stress ? 2012 : 771);
  return { revision: old.revision, depths, failed };
}

export function strikes(build, dir, baseline, checks) {
  const produce = build.version === first && dir;
  const records = {};
  for (const [i, kind] of batches.entries()) {
    const file = join('docs', 'metrics', first + '-' + kind + '.json.gz');
    const stress = i === 1;
    const run = dir ? packed(join(dir, kind + '.json.gz')) : null;
    if (run) assert.equal(run.revision, build.revision);
    if (produce) {
      validate(run, stress);
      const before = compare(packed(join(baseline, 'depth', kind + '.json.gz')), run, stress);
      save(file, { run, before });
    } else {
      const { run: accepted, before } = packed(file);
      validate(accepted, stress);
      assert.equal(before.revision, prior);
      assert.equal(before.depths.length, accepted.rows.length);
      assert.equal(before.failed.length, stress ? 2012 : 771);
      for (const f of before.failed) assert(before.depths[f.i] > 0.002 || f.approach < -0.002);
      if (run) assert.deepEqual(run, { ...accepted, revision: build.revision });
      else if (build.version === first) assert.equal(accepted.revision, build.revision);
    }
    records[kind] = hash(file);
    if (!dir) assert.equal(records[kind], checks[kind]);
  }
  return records;
}
