// Combine complete runs only. A failed or interrupted condition must remain
// visible. Retain the unrounded metrics so readers can regroup by corner.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const [root, prefix, kind] = process.argv.slice(2);
assert(
  root && prefix && ['matrix', 'exercises'].includes(kind),
  'node scripts/report-circuits.mjs input-dir output-prefix matrix|exercises',
);
const matrix = kind === 'matrix';
const directories = matrix ? ['gp', 'north', 'south'] : ['brake', 'late', 'step', 'exit', 'kerb'];
const keys = new Set();
const runs = [];
const groups = {};
const files = [];
function count(name, label, failed) {
  const group = (groups[name] ??= {});
  const row = (group[label] ??= { total: 0, failed: 0, failureRate: 0 });
  row.total++;
  if (failed) row.failed++;
  row.failureRate = row.failed / row.total;
}
for (const id of directories) {
  const dir = matrix ? id : 'drills-' + id;
  const data = JSON.parse(readFileSync(join(root, dir, 'results.json'), 'utf8'));
  const rows = matrix ? data : data.runs;
  assert.equal(rows.length, matrix ? 48 : 144, dir);
  if (!matrix) {
    const meta = { ...data };
    delete meta.runs;
    if (meta.fixed) meta.fixed = basename(dirname(meta.fixed)) + '/' + basename(meta.fixed);
    files.push({ dir, ...meta });
  }
  for (const row of rows) {
    assert.equal(matrix ? row.id : row.episode.kind, id);
    const tuple = [row.car, row.mode, Number(row.tuned), row.device].join('-');
    const key = id + '-' + tuple;
    assert(!keys.has(key), key);
    keys.add(key);
    const failed = row.status !== 'pass';
    if (!failed && matrix) {
      assert(row.valid > 0 && row.analysis.corners.length > 0);
      assert.equal(
        row.analysis.corners.reduce((sum, c) => sum + c.ticks, 0),
        row.analysis.ticks,
      );
    }
    count('all', 'total', failed);
    count('condition', tuple, failed);
    count(matrix ? 'track' : 'exercise', id, failed);
    for (const k of ['car', 'drive', 'mode', 'tuned', 'device']) count(k, row[k], failed);
    runs.push(matrix ? { key, ...row } : row);
  }
}
for (const [field, size] of Object.entries({
  car: 8,
  drive: 4,
  mode: 3,
  device: matrix ? 1 : 3,
  tuned: 2,
})) {
  assert.equal(Object.keys(groups[field]).length, size);
}
assert.equal(Object.keys(groups.condition).length, matrix ? 48 : 144);
const meta = matrix ? runs : files;
for (const field of ['revision', 'driver', 'seed', 'assists']) {
  assert.equal(new Set(meta.map((r) => r[field])).size, 1, field);
}
assert.equal(new Set(runs.map((r) => r.physics)).size, 1);
const path = prefix + '-' + kind + '.json.gz';
writeFileSync(path, gzipSync(JSON.stringify({ files, groups, runs }), { level: 9 }));
console.log(path, groups.all.total);
