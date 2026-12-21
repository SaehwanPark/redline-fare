import assert from 'node:assert/strict';
import { gzipSync, gunzipSync } from 'node:zlib';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { frame } from './art-sheets.mjs';
import { backends, file, read, sha } from './art-camera-views.mjs';

const [version, ...paths] = process.argv.slice(2);
assert(/^\d+\.\d+\.\d+$/.test(version));
const output = 'docs/metrics/' + version + '-street-contrast.json.gz';
// Measure the boundary of the same inner shape on every build. Counting
// the new outer dark rim as a bright arrow would penalise a dark road.
function boundary(sample) {
  const mask = new Set();
  const runs = sample.spans.guide;
  for (let k = 0; k < runs.length; k += 2) for (let j = runs[k]; j < runs[k + 1]; j++) mask.add(j);
  assert.equal(mask.size, sample.coverage.guide.visible);
  const pairs = [];
  for (const i of mask)
    for (const d of [1, -1, 1280, -1280]) {
      if (mask.has(i + d) || mask.has(i + 2 * d)) continue;
      if (i % 1280 <= 1 || i % 1280 >= 1278 || i < 2560 || i >= 1280 * 718) continue;
      pairs.push([i, i + 2 * d]);
    }
  assert(pairs.length > 10);
  return pairs;
}
function collect() {
  assert.equal(paths.length, 3);
  const rows = [];
  for (const backend of backends)
    for (const scene of ['broad', 'merge', 'parkway', 'old-city']) {
      const key = scene + '-' + backend;
      const points = boundary(read(paths[0], key + '.shops.json'));
      const variants = paths.map((d) => {
        const { state, build } = read(d, key + '.trace.json');
        const path = join(d, key + '.png');
        const rgb = frame(path, 'null');
        assert.equal(rgb.length, 1280 * 720 * 3);
        const y = (i) => 54 * rgb[3 * i] + 183 * rgb[3 * i + 1] + 19 * rgb[3 * i + 2];
        return {
          build,
          state: sha(JSON.stringify(state)),
          png: file(path),
          values: points.map(([a, b]) => [y(a), y(b)]),
        };
      });
      rows.push({ key, points, variants });
    }
  const builds = rows[0].variants.map((v) => v.build);
  const rejected = execFileSync(
    'git',
    ['diff', builds[0].revision, builds[1].revision, '--', 'src/renderer/city-overlays.ts'],
    { encoding: 'utf8' },
  );
  const spawn = ['light-visibility', 'old-anchored', 'visibility'].map((folder) => {
    const d = join(paths[2], folder);
    return read(d, 'stats.json').map((r) => ({
      ...r,
      sha: file(
        d,
        (r.backend.endsWith('WebGL2') ? 'webgl2' : 'default') +
          '-' +
          r.time.replace(':', '') +
          '.png',
      ),
    }));
  });
  return { builds, rows, spawn, rejected };
}
const data = paths.length ? collect() : JSON.parse(gunzipSync(readFileSync(output)));
assert.equal(data.rows.length, 8);
assert.equal(data.builds[2].version, version);
assert(data.rejected.includes('streetChevron'));
for (const { key, points, variants } of data.rows) {
  const median = variants.map((v, k) => {
    assert.deepEqual(v.build, data.builds[k]);
    assert.equal(v.state, variants[0].state);
    assert.equal(v.values.length, points.length);
    const diffs = v.values.map(([a, b]) => Math.abs(a - b) / 256).sort((a, b) => a - b);
    return diffs[diffs.length >> 1];
  });
  assert(median[2] > median[0]);
  console.log(key, points.length, median.map((x) => x.toFixed(1)).join(' / '));
}
for (let i = 0; i < 8; i++) {
  const [prior, a, b] = data.spawn.map((rows) => rows[i]);
  for (const row of [prior, a, b]) {
    assert.equal(row.time, prior.time);
    assert.equal(row.backend, prior.backend);
    assert(row.drawCalls > 0 && row.drawCalls <= 100);
    if (row.time === '01:00' || row.time === '18:00')
      assert(row.road > 8 && row.trunk > row.road + 5 && row.wall > 5);
  }
  for (const row of [a, b]) assert(row.paint >= 950 && row.lampTop - row.trunkY === 21);
  assert(Math.abs(a.trunkY - 586) <= 1);
  assert(Math.abs(b.trunkY - a.trunkY - 12) <= 1);
  assert(Math.abs(a.trunk - prior.trunk) < 2);
  console.log(a.time, a.trunkY, b.trunkY, a.trunk, b.trunk, b.road, b.paint);
}
if (paths.length) writeFileSync(output, gzipSync(JSON.stringify(data), { level: 9 }));
