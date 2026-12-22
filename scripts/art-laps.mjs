import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { lapData, lapId, verifyLap } from './art-lap-data.mjs';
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
const key = new Map(reference.map((r) => [r.key, r]));
const earlier = version === '1.27.1' ? null : unpack(file('1.27.1', 'art-laps'));
const campaign = [];
let revision;
if (root) {
  const build = JSON.parse(readFileSync(join(root, 'S1-webgpu.trace.json'), 'utf8')).build;
  assert.equal(build.version, version);
  revision = build.revision;
  campaign.push(...lapData(join(root, 'laps')));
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
  const k = lapId(r),
    prev = key.get(k);
  verifyLap({ r, hash }, prev, revision, 1, 71);
  key.delete(k);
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
