// Replay the predeclared 1.24.1 acceptance checks on the published archives,
// using nearest-rank percentiles without rounding or dropping failed rows.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const root = process.argv[2] ?? 'docs/metrics';
const bounds = {
  ff_compact: [0.36, 1, 0.4],
  ff_exec: [0.34, 1.01, 0.4],
  fr_coupe: [0.33, 1.1, 0.4],
  fr_grand: [0.32, 1.14, 0.4],
  awd_hatch: [0.33, 1.1, 0.4],
  awd_rally: [0.32, 1.21, 0.6],
  rr_targa: [0.3, 1.14, 0.5],
  rr_classic: [0.29, 1.19, 0.6],
};
function load(label, matrix = false) {
  const file = label + (matrix ? '-matrix' : '-exercises') + '.json.gz';
  const { runs } = JSON.parse(gunzipSync(readFileSync(join(root, file))).toString());
  const rows = new Map();
  for (const row of runs) {
    const { key } = row;
    assert(!rows.has(key), key);
    assert.equal(row.status, 'pass', key);
    assert.equal(row.maxAir + row.limits.speed + row.limits.vertical, 0, key);
    rows.set(key, row);
  }
  assert.equal(rows.size, matrix ? 144 : 720);
  return rows;
}
function compare(a, b) {
  for (const k of ['car', 'drive', 'mode', 'device', 'tuned', 'pack', 'seed', 'episode', 'parts']) {
    assert.deepEqual(a[k], b[k], a.key + ' ' + k);
  }
}
function quantile(rows, metric, rank) {
  const values = rows.map(metric).sort((a, b) => a - b);
  assert(values.every(Number.isFinite));
  return values[Math.ceil((values.length * rank) / 100) - 1];
}
const base = load('1.24.1', true);
const laps = load('1.25.0', true);
for (const [key, a] of base) {
  const b = laps.get(key);
  compare(a, b);
  assert(b.valid && b.best <= a.best * 1.01 && b.peak >= a.peak * 0.98, key);
}
console.log(laps.size, 'valid lap pairs');
const brakeSlip = (r) => (100 * r.totals.brakeSlipTicks) / r.totals.ticks;
const driveSlip = (r) => (100 * r.totals.driveSlipTicks) / r.totals.ticks;
for (const [before, after] of [
  ['1.24.1', '1.25.0'],
  ['1.25.0-original-hold', '1.25.0-candidate-hold'],
]) {
  const source = load(before);
  for (const suffix of ['', '-fixed']) {
    const label = after + suffix;
    const result = load(label);
    for (const [key, a] of source) {
      const b = result.get(key);
      compare(a, b);
      if (suffix) {
        assert.equal(b.eventTick, a.eventTick, key);
        assert.equal(b.ticks, a.ticks, key);
      }
      if (['step', 'late'].includes(b.episode.kind)) assert(b.worstSide < a.worstSide + 0.5, key);
      if (b.episode.kind === 'brake') assert(b.brakingM > 0, key);
    }
    for (const kind of ['brake', 'exit']) {
      const rows = [...source.values()].filter((r) => r.episode.kind === kind);
      const next = rows.map((r) => result.get(r.key));
      const braking = kind === 'brake';
      const metric = braking ? brakeSlip : driveSlip;
      const pct = braking ? 50 : 95;
      const improvement = quantile(rows, metric, pct) - quantile(next, metric, pct);
      console.log(label, kind, 'percentage points saved', improvement);
      assert(improvement >= (braking ? 20 : 5), label + ' ' + kind);
      for (const [car, [distance, speed, yaw]] of Object.entries(bounds)) {
        const a = rows.filter((r) => r.car === car),
          b = next.filter((r) => r.car === car);
        assert.equal(a.length, 18);
        function guard(get, p, sign, bound) {
          const delta = quantile(b, get, p) - quantile(a, get, p);
          assert(sign * delta <= bound, [label, kind, car, p, delta, bound].join(' '));
        }
        if (braking) {
          for (const p of [50, 95]) guard((r) => r.brakingM, p, 1, distance);
        } else {
          for (const p of [5, 50]) guard((r) => r.exit, p, -1, speed);
          for (const p of [50, 95]) guard((r) => r.section.yawErrorDegS[1], p, 1, yaw);
        }
      }
    }
  }
}
