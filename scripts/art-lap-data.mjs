import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { read, sha } from './art-camera-views.mjs';

export const lapId = (r) => [r.id, r.car, r.mode, Number(r.tuned), r.device].join('-');

export function lapData(root) {
  const campaign = [];
  for (const track of ['gp', 'north', 'south']) {
    const dir = join(root, track);
    const rows = read(dir, 'results.json');
    assert.equal(rows.length, 48);
    for (const r of rows) {
      assert.equal(r.id, track);
      const k = [r.car, r.mode, Number(r.tuned)].join('-');
      const input = readFileSync(join(dir, k + '.f64'));
      assert.equal(input.length, r.ticks * (r.device === 'mouse' ? 32 : 24));
      assert.deepEqual(read(dir, k + '.json'), r);
      campaign.push({ r, hash: sha(input) });
    }
  }
  return campaign;
}

// The original 1.25.0 report only published totals for the whole lap.
function lapTotals(r) {
  const totals = { ...r, telemetry: { ...r.telemetry }, analysis: { ...r.analysis } };
  delete totals.telemetry.sections;
  delete totals.analysis.corners;
  return totals;
}

// Compare the original tapes and detailed measurements independently of
// the published totals. Include the five-lap run as a distinct group.
const campaigns = ['after-analog', 'after-keyboard', 'after-mouse', 'five-analog'];

export function captureReference(folder, revision) {
  return campaigns.map((group) =>
    lapData(join(folder, 'v3-' + group)).map(({ r, hash }) => {
      assert.equal(r.revision, revision);
      assert.equal(r.physics, 2);
      return { key: lapId(r), input: hash, measurement: sha(JSON.stringify(r)) };
    }),
  );
}

export function checkReference(group, source, revision) {
  assert.equal(source.length, 144);
  const reference = new Map(source.map((item) => [item.key, item]));
  let bytes = 0;
  let corners = 0;
  for (const { r, hash } of group) {
    const key = lapId(r);
    const expected = reference.get(key);
    assert(expected, key);
    reference.delete(key);
    assert.equal(hash, expected.input, key + ' input');
    const original = { ...r, revision, physics: 2 };
    assert.equal(sha(JSON.stringify(original)), expected.measurement, key + ' telemetry');
    assert(r.analysis.corners.length > 0);
    assert.equal(r.analysis.corners.length, r.telemetry.sections.length);
    corners += r.analysis.corners.length;
    bytes += r.ticks * (r.device === 'mouse' ? 32 : 24);
  }
  assert.equal(reference.size, 0);
  return { bytes, corners };
}

export function verifyLap({ r, hash }, baseline, revision, count, seed) {
  const key = lapId(r);
  assert(baseline, key);
  assert.equal(baseline.physics, 2);
  assert.equal(r.revision, revision);
  assert.equal(r.status, 'pass');
  assert(
    r.valid === count &&
      r.physics === 3 &&
      r.reason === null &&
      r.seed === seed &&
      r.telemetry.missing === 0,
  );
  assert(Object.values(r.limits).every((n) => n === 0));
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.deepEqual(
    { ...lapTotals(r), key, revision: baseline.revision, physics: 2 },
    baseline,
    key,
  );
}
