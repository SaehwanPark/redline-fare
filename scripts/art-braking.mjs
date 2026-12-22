import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { brakeControls } from './art-brake-controls.mjs';

const file = 'docs/metrics/1.33.0-braking.json.gz';
const packed = (path) => JSON.parse(gunzipSync(readFileSync(path)));
function verifyStop(r) {
  assert(r.kmh === 0 ? r.peak < 15 : r.peak - r.entry < 0.04 && Math.abs(r.first - r.entry) < 0.04);
  assert(r.ticks > r.rest && r.rest > 0);
  assert(r.hold ? r.ticks < 240 : r.ticks === 240);
  assert(r.speedError < 0.000001 && r.back < 0.0001);
  assert(r.hits === 0 && r.gap < 0.0001);
  assert(r.error < 0.00001 && Math.abs(r.rolled - r.travelled) < 0.00001);
  assert(r.brakeTicks === r.ticks && r.hazards === r.ticks);
  assert(r.release < 0.00001 && r.rpmError < 10 && r.lift < 0.001);
}

function verifyLaunch(a, b) {
  const state = packed('docs/metrics/1.32.0-art.json.gz').files;
  assert.equal(a.commit, state['merge-webgpu'].trace.build.revision);
  const paired = brakeControls().files['1.32.0'];
  for (const rows of [a.rows, b.rows]) {
    assert.equal(rows.length, 6);
    assert.equal(new Set(rows.map((r) => r.scene + r.mode)).size, 6);
  }
  for (const [i, old] of a.rows.entries()) {
    const r = b.rows[i],
      k = r.scene + '-webgpu',
      historic = state[k].trace.state;
    assert.deepEqual([r.scene, r.mode, r.entry], [old.scene, old.mode, old.entry]);
    assert(
      ['merge', 'parkway'].includes(r.scene) && ['driver', 'fixed', 'onRelease'].includes(r.mode),
    );
    assert.equal(old.tick, historic.vehicle.tick);
    assert.equal(old.gap, 0);
    assert.equal(old.hits, 0);
    assert.equal(old.release - old.entry, 72);
    assert.equal(r.tick, old.tick + r.extra);
    assert.equal(r.release, r.scene === 'merge' ? 601 : 599);
    assert(old.peak > 39 && r.peak < 18.5);
    if (r.mode === 'fixed') {
      assert.equal(old.input, historic.input);
      assert.equal(r.input, old.input);
      assert.equal(r.extra, 0);
      assert.equal(r.hits, r.scene === 'merge' ? 2 : 0);
      assert.deepEqual(
        r.contacts.map((c) => [c.kind, c.tick]),
        r.scene === 'merge'
          ? [
              ['wall', 903],
              ['wall', 1808],
            ]
          : [],
      );
    } else {
      assert.equal(r.hits, 0);
      if (r.mode === 'onRelease') {
        assert.equal(r.extra, r.release - old.release);
        assert.equal(old.input, historic.input);
        assert(r.gap < 0.002);
      }
    }
    assert.notEqual(paired[k].trace.state.input, historic.input);
  }
}

export function brakeEvidence(data = packed(file)) {
  const { build, before, after, original, arrival, keys } = data;
  const a = before.rows,
    b = after.rows;
  assert.equal(build.version, '1.33.0');
  assert.equal(build.zip, '3ea0218f0bee4ca732bc06d42315c80804f7715a3431d5a4fc92bc028ea9e0ac');
  assert.equal(build.revision, after.commit);
  assert.equal(before.commit, 'f0502dca4be68630bdc0c407f89a591655212d4b');
  assert.equal(before.seed, 20261219);
  assert.equal(after.seed, before.seed);
  assert.equal(b.length, 2816);
  assert.equal(a.length, b.length);
  const key = (r) => [r.preset, r.anchor, r.kmh, r.hold];
  assert.equal(new Set(b.map((r) => key(r).join())).size, b.length);
  assert.equal(new Set(b.map((r) => r.preset)).size, 8);
  assert.equal(new Set(b.map((r) => r.anchor)).size, 44);
  for (const [i, r] of b.entries()) {
    const prior = a[i];
    assert.deepEqual(key(r), key(prior));
    assert([0, 12, 24, 30].includes(r.kmh));
    assert.equal(typeof r.hold, 'boolean');
    assert.equal(r.entry, prior.entry);
    assert(Math.abs(r.entry - r.kmh) < 0.05);
    assert.equal(r.distance, prior.distance);
    assert(prior.peak > r.peak && prior.rolled < 0.0001 && prior.brakeTicks === 0);
    verifyStop(r);
  }
  verifyLaunch(original, arrival);
  const first = packed('docs/metrics/1.25.0-endurance.json.gz').cityInputs;
  assert.equal(keys.seed, first.seed);
  assert.equal(keys.frameMs, 50);
  assert.equal(keys.frames.length, 39347);
  assert.equal(
    keys.frames.findIndex((v, i) => v !== first.frames[i]),
    1381,
  );
  assert.deepEqual(keys.trips[0].offer, first.trips[0].offer);
  assert.deepEqual(keys.issued, first.issued);
  assert.deepEqual(
    keys.trips.map((t) => t.frame),
    [3422, 8457, 12678, 16593, 21231, 26743, 33570, 39347],
  );
  let earned = 0;
  for (const [i, t] of keys.trips.entries()) {
    earned += t.report.totalPayout;
    assert.equal(t.progression.completedCalls, i + 1);
    assert.equal(t.progression.wallet, earned);
    assert.equal(t.progression.totalEarnings, earned);
  }
  assert.equal(earned, 1986);
  return data;
}

if (import.meta.main) {
  const [folder, prior] = process.argv.slice(2);
  if (folder) {
    const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
    const load = (k) => read(join(folder, k + '.json'));
    const data = brakeEvidence({
      build: load('broad-webgpu.trace').build,
      before: read(prior),
      after: load('current'),
      original: load('original'),
      arrival: load('arrival'),
      keys: load('keys'),
    });
    writeFileSync(file, gzipSync(JSON.stringify(data)));
  }
  const { before, after, arrival } = brakeEvidence();
  for (const kmh of [0, 12, 24, 30]) {
    const groups = [before, after].map((x) => x.rows.filter((r) => r.kmh === kmh));
    console.log(
      kmh,
      groups[0].length,
      'peak',
      ...groups.map((rows) => Math.max(...rows.map((r) => r.peak))),
    );
  }
  for (const k of ['gap', 'speedError', 'error', 'rpmError', 'lift', 'back'])
    console.log(k, Math.max(...after.rows.map((r) => r[k])));
  for (const r of arrival.rows) console.log(r.scene, r.mode, r.extra, r.hits, r.gap);
}
