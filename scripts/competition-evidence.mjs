import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';

export function evidence(name, validate) {
  const source = process.argv[2];
  const file = 'docs/data/competition/' + name + '.json.gz';
  const data = {};
  if (source) {
    for (const path of readdirSync(source, { recursive: true }).sort()) {
      if (!path.endsWith('.json') && !path.endsWith('.json.gz')) continue;
      const raw = readFileSync(join(source, path));
      data[path.replace(/\.json(\.gz)?$/, '')] = JSON.parse(
        path.endsWith('.gz') ? gunzipSync(raw) : raw,
      );
    }
  } else Object.assign(data, JSON.parse(gunzipSync(readFileSync(file))));
  const versions = new Set(Object.values(data).map((r) => r.revision ?? r.summary?.revision));
  assert.equal(versions.size, 1);
  assert.match(versions.values().next().value, /^[0-9a-f]{40}$/);
  console.log(name, ...versions);
  validate(data);
  if (source) writeFileSync(file, gzipSync(JSON.stringify(data), { level: 9 }));
}

export function controls(rows) {
  const expected = ['ko', 'en'].flatMap((lang) =>
    ['analog', 'keyboard', 'mouse'].map((device) => lang + '/' + device),
  );
  assert.deepEqual(rows.map((r) => r.language + '/' + r.device).sort(), expected.sort());
  for (const row of rows) assert.deepEqual(row.errors, []);
}

export function budget({ summary: s, frames }, backend) {
  assert.deepEqual(s.errors, []);
  assert.equal(s.backend, backend);
  assert.equal(s.webgpu, backend === 'webgpu');
  assert.equal(s.ticks, s.inputs);
  assert.equal(s.ticks, s.other);
  const column = (k) => frames.filter((_, i) => i % 10 === k);
  const ms = column(0).sort((a, b) => a - b);
  assert.equal(frames.length, 10 * s.count);
  assert(ms[0] > 0 && ms.reduce((a, b) => a + b, 0) >= 180000);
  assert.equal(Math.max(...column(2), ...column(3)), s.calls);
  assert(Math.min(...column(2)) > 0);
  for (const p of [95, 99])
    assert.equal(+ms[Math.ceil((ms.length * p) / 100) - 1].toFixed(3), s['p' + p]);
  assert(s.p95 <= 17 && s.p99 <= 33.4 && s.calls <= 100 && s.cold <= 20 * 1024 ** 2);
  console.log(backend, s.count, s.p95, s.p99, s.calls, s.cold, s.ticks, s.panMin, s.panMax);
}
