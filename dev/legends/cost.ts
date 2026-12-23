import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { legends } from '../../src/shared/circuit/legends';

const cars = process.argv.slice(2);
assert(cars.length > 0 && cars.every((c) => legends.some((k) => k === c)));
const root = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/legends/budget';
let revision = '',
  browser = '';
function confirm(source: string, chrome: string) {
  if (!revision) {
    revision = source;
    browser = chrome;
  }
  assert.match(revision, /^[a-f0-9]{40}$/);
  assert.equal(source, revision);
  assert.equal(browser, chrome);
}
function intervals(values: number[]) {
  const a = values.slice().sort((x, y) => x - y);
  const percentile = (p: number) => +a[Math.ceil(a.length * p) - 1]!.toFixed(3);
  const p95 = percentile(0.95),
    p99 = percentile(0.99),
    max = percentile(1);
  assert(values.length > 0 && a[0]! > 0 && p95 <= 17 && p99 <= 33.4);
  return { p95, p99, max };
}
function hash(x: Buffer) {
  return createHash('sha256').update(x).digest('hex');
}

const north = [];
for (const car of cars) {
  let reference: number[] | undefined;
  for (const height of [900, 1080]) {
    const width = height === 900 ? 1440 : 1920;
    for (const time of ['midday', 'late_night'])
      for (const path of ['gpu', 'gl']) {
        const name = path + '-' + time;
        const file = readFileSync(root + '/' + car + '-' + height + '/' + name + '.json');
        const { summary: r, frames: raw } = JSON.parse(file.toString('utf8'));
        confirm(r.revision, r.chrome);
        assert(
          r.name === name &&
            r.seconds === 180 &&
            r.viewport.width === width &&
            r.viewport.height === height,
        );
        assert(
          (path === 'gl' ? r.backend.endsWith('WebGL2') : r.backend === 'WebGPU') &&
            r.ghostBytes > 0,
        );
        assert(r.cold <= 20_000_000 && r.cold > 0);
        const data = raw as number[];
        assert(data.every(Number.isFinite) && data.length === 6 * r.frames);
        const series = (i: number) => data.filter((_, j) => j % 6 === i);
        const ms = series(0),
          duration = ms.reduce((a, b) => a + b) / 1000;
        assert(duration > 179.9);
        const times = intervals(ms);
        assert.deepEqual([r.p95, r.p99, r.max], [times.p95, times.p99, times.max]);
        assert.equal(r.calls, Math.max(...series(1)));
        assert.equal(r.triangles, Math.max(...series(2)));
        assert(r.calls > 0 && r.calls <= 100 && r.triangles > 0);
        assert.deepEqual(r.scale, [Math.min(...series(3)), Math.max(...series(3))]);
        assert(r.peakMiB > 0 && r.peakMiB === Math.max(...series(5)));
        if (reference) assert.deepEqual(r.end, reference);
        else reference = r.end;
        north.push({ car, ...r, duration, raw: hash(file) });
      }
  }
}
const city = [];
for (const path of ['default', 'webgl2']) {
  const prefix = root + '/city-' + cars[0] + '/' + path;
  const result = JSON.parse(readFileSync(prefix + '.json', 'utf8'));
  const csv = readFileSync(prefix + '.csv');
  const rows = csv
    .toString()
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => line.split(',').map(Number));
  confirm(result.revision, result.browser);
  assert(path === 'default' ? result.backend === 'WebGPU' : result.backend.endsWith('WebGL2'));
  assert(
    rows.length === result.frames &&
      result.elapsedSec >= 209.9 &&
      result.firstSettlementTick === 24638,
  );
  assert(result.trips > 0 && !result.poseChanges && !result.exercise && !result.errors.length);
  const initial = rows.slice(0, result.initial.frames);
  const stats = intervals(initial.map((r) => r[1]!));
  const all = intervals(rows.map((r) => r[1]!));
  assert.equal(initial.at(-1)![0]! >= 188 * 120, true);
  assert.equal(result.peakCalls, Math.max(...rows.map((r) => r[2]!)));
  assert(result.peakCalls <= 100 && result.peakCalls > 0 && result.peakHeapMiB > 0);
  city.push({ ...result, initial: { frames: initial.length, ...stats }, all, raw: hash(csv) });
}
writeFileSync(
  root + '/' + cars[0] + '-cost.json',
  JSON.stringify({ revision, browser, north, city }, null, 2) + '\n',
);
console.table(
  north.map(({ name, car, viewport, p95, p99, max, calls, triangles, cold, peakMiB }) => ({
    name,
    car,
    height: viewport.height,
    p95,
    p99,
    max,
    calls,
    triangles,
    cold,
    peakMiB,
  })),
);
console.table(
  city.map(({ backend, initial, peakCalls, peakTriangles, peakHeapMiB }) => ({
    backend,
    ...initial,
    peakCalls,
    peakTriangles,
    peakHeapMiB,
  })),
);
