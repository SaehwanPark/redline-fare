import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

// Both reference archives predate the glancing-contact fix. These laps
// never hit a barrier, so only the physics ID and build hash may change.
const file = (version, kind) => 'docs/metrics/' + version + '-' + kind + '.json.gz';
const unpack = (name) => JSON.parse(gunzipSync(readFileSync(name)));
const reference = unpack(file('1.25.0', 'control-laps')).after.filter((r) => r.device === 'analog');
const wheels = unpack(file('1.27.0', 'wheel-stress')).runs;
const [version, root] = process.argv.slice(2);
assert(/^\d+\.\d+\.\d+$/.test(version), 'Pass the release version and optional capture directory');
const filename = file(version, 'art-laps');
const id = (r) => [r.id, r.car, r.mode, Number(r.tuned), r.device].join('-');
const key = new Map(reference.map((r) => [r.key, r]));
const earlier = version === '1.27.1' ? null : unpack(file('1.27.1', 'art-laps'));
const campaign = [];
let revision;
if (root) {
  const build = JSON.parse(readFileSync(join(root, 'S1-webgpu.trace.json'), 'utf8')).build;
  assert.equal(build.version, version);
  revision = build.revision;
  for (const track of ['gp', 'north', 'south']) {
    const dir = join(root, 'laps', track);
    const rows = JSON.parse(readFileSync(join(dir, 'results.json'), 'utf8'));
    assert.equal(rows.length, 48);
    for (const r of rows) {
      const k = [r.car, r.mode, Number(r.tuned)].join('-');
      const input = readFileSync(join(dir, k + '.f64'));
      assert.equal(input.length, r.ticks * 24);
      assert.deepEqual(JSON.parse(readFileSync(join(dir, k + '.json'), 'utf8')), r);
      campaign.push({ r, hash: createHash('sha256').update(input).digest('hex') });
    }
  }
} else {
  const stored = unpack(filename);
  revision = stored.revision;
  campaign.push(...stored.campaign);
}
if (!root) assert.equal(revision, unpack(file(version, 'art')).build.revision);
assert.equal(campaign.length, 144);
assert.equal(key.size, 144);
let total = 0;
for (const [i, { r, hash }] of campaign.entries()) {
  const k = id(r),
    prev = key.get(k);
  assert(prev, k);
  key.delete(k);
  assert.equal(prev.physics, 2);
  assert.equal(r.revision, revision);
  assert.equal(r.status, 'pass');
  assert(
    r.valid === 1 &&
      r.physics === 3 &&
      r.reason === null &&
      r.seed === 71 &&
      r.telemetry.missing === 0,
  );
  assert(Object.values(r.limits).every((x) => x === 0));
  assert(/^[a-f0-9]{64}$/.test(hash));
  const a = { ...r, telemetry: { ...r.telemetry }, analysis: { ...r.analysis } };
  delete a.telemetry.sections;
  delete a.analysis.corners;
  assert.deepEqual({ ...a, key: k, revision: prev.revision, physics: 2 }, prev, k);
  const wheel = wheels.find(
    (w) => w.id === r.id && w.car === r.car && w.mode === r.mode && w.tuned === r.tuned,
  );
  assert(wheel && wheel.ticks === r.ticks && wheel.best.time === r.best, k);
  assert.deepEqual(wheel.best.splits, r.sectors, k);
  if (earlier) {
    const base = earlier.campaign[i];
    assert.equal(hash, base.hash, k);
    assert.deepEqual({ ...r, revision: base.r.revision }, base.r, k);
  }
  total += r.ticks;
}
assert.equal(key.size, 0);
if (root) writeFileSync(filename, gzipSync(JSON.stringify({ revision, campaign }), { level: 9 }));
console.log(version, revision, campaign.length, 'valid laps', total, 'ticks checked');
