import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';

const dir = process.argv[2];
const file = 'docs/data/competition/selection.json.gz';
function collect(root) {
  const reports = {};
  for (const name of readdirSync(root)
    .filter((s) => s.endsWith('.json'))
    .sort())
    reports[name] = JSON.parse(readFileSync(join(root, name), 'utf8'));
  for (const name of readdirSync(join(root, 'budget')).filter((s) => /^(gl|gpu)-.*json$/.test(s)))
    reports[name] = JSON.parse(readFileSync(join(root, 'budget', name), 'utf8'));
  return reports;
}
const data = dir ? collect(dir) : JSON.parse(gunzipSync(readFileSync(file)));
const get = (key) => {
  const report = data[key + '.json'];
  assert(report, key);
  assert.equal(report.errors?.length ?? 0, 0);
  return report;
};
const combinations = (rows) => rows.map((r) => [r.language, r.device].join('/')).sort();
const expected = ['ko', 'en']
  .flatMap((lang) => ['analog', 'keyboard', 'mouse'].map((d) => lang + '/' + d))
  .sort();
for (const backend of ['webgpu', 'webgl2']) {
  const { rows } = get(backend + '-selection');
  assert.equal(rows.length, 117);
  assert.equal(new Set(rows.map((r) => [r.id, r.car, r.mode].join('/'))).size, 117);
  assert.equal(rows.filter((r) => r.target).length, 5);
  assert.deepEqual(combinations(get(backend + '-filter').rows), expected);
  const laps = Object.values(data).filter((r) => r.backend === backend && r.device);
  assert.deepEqual(combinations(laps), expected);
  for (const lap of laps) {
    assert.equal(lap.errors.length, 0);
    assert.equal(lap.drills.length, 2);
    assert(lap.stats.calls <= 100 && lap.stored.bytes > 0);
    assert.deepEqual(lap.requests, [lap.ref.file, lap.ref.file]);
  }
  const saved = get(backend + '-upgrade');
  assert.equal(saved.rounds, 2);
  assert.equal(saved.hashes.length, 2);
  assert.deepEqual(saved.hashes, get('webgpu-upgrade').hashes);
  const storage = get(backend + '-storage');
  assert.equal(storage.recovery.length, 4);
  assert.equal(storage.quotaResults.length, 3);
  const prefix = backend === 'webgpu' ? 'gpu' : 'gl';
  for (const time of ['midday', 'late_night']) {
    const { summary: s, frames } = get(prefix + '-' + time);
    const ms = frames.filter((_, i) => i % 6 === 0).sort((a, b) => a - b);
    assert.equal(ms.length, s.frames);
    assert(ms[0] > 0 && ms.reduce((a, b) => a + b, 0) >= (s.seconds - 0.1) * 1000);
    assert.equal(Math.max(...frames.filter((_, i) => i % 6 === 1)), s.calls);
    for (const p of [95, 99])
      assert.equal(+ms[Math.ceil((ms.length * p) / 100) - 1].toFixed(3), s['p' + p]);
    assert(s.p95 <= 17 && s.p99 <= 33.4 && s.calls <= 100 && s.cold <= 20 * 1024 ** 2);
    console.log(backend, time, s.frames, s.p95, s.p99, s.calls, s.cold);
  }
}
if (dir) writeFileSync(file, gzipSync(JSON.stringify(data), { level: 9 }));
