import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { legends, records, type Legend } from '../../src/shared/circuit/legends';

// Frozen before the first vehicle implementation in docs/legends-reference.md.
const gates: Record<Legend, number[][]> = {
  gt2: [
    [196, 30],
    [104, 21],
    [24, 4],
    [309, 25],
    [11.73, 1.35],
  ],
  gt3: [
    [208, 31],
    [106, 21],
    [25, 4],
    [291, 24],
    [12.6, 1.45],
  ],
};
const car = legends.find((c) => c === process.argv[2]);
assert(car);
const dir = process.argv[3] ?? 'artifacts/legends';
function measure(car: Legend, seed: number) {
  const key = dir + '/' + car + '-north-' + seed;
  const r = JSON.parse(readFileSync(key + '.json', 'utf8'));
  const data = new Float64Array(
    Uint8Array.from(gunzipSync(readFileSync(key + '.samples.gz'))).buffer,
  );
  assert(r.valid === 1 && r.seed === seed && data.length === 44 * r.ticks);
  let f = Infinity,
    b = Infinity,
    tf = 0,
    tb = 0,
    d = 0,
    km = Infinity,
    peak = 0;
  const times: number[] = [];
  const stride = 44;
  let j = 0;
  for (let i = 0; i < data.length; i += stride) {
    if (data[i + 1] !== 1) continue;
    const s = data[i + 2]!,
      t = data[i + 3]!,
      v = data[i + 4]!;
    peak = Math.max(peak, v);
    if (s >= 2180 && s <= 2560 && v < f) {
      f = v;
      tf = t;
    }
    if (s >= 3780 && s <= 4040 && v < b) {
      b = v;
      tb = t;
    }
    if (s >= 17800 && s <= 20100) d = Math.max(d, v);
    if (s >= 17800 && s < 20102) {
      if (!j) j = i - stride;
      while (data[j + stride + 2]! < s - 1000) j += stride;
      const a = data[j + 2]!,
        z = data[j + stride + 2]!;
      if (s >= 18800 && s <= 20100 && z > a) {
        const at = data[j + 3]! + (s - 1000 - a) / (z - a) / 120;
        km = Math.min(km, t - at);
      }
    }
    if (s >= times.length * 1000) times.push(t);
  }
  const values = [f, b, tb - tf, d, km];
  const pass = values.every((x, i) => Math.abs(x - gates[car][i]![0]!) <= gates[car][i]![1]!);
  return { seed, time: r.results[0].time, values, peak, pass, times };
}
const runs = [14729, 58313, 91009].map((seed) => measure(car, seed));
const median = runs.map((r) => r.time).sort((a, b) => a - b)[1]!;
const error = 100 * (median / records[car] - 1);
console.table(runs.map((r) => [r.seed, r.time, ...r.values, r.peak, r.pass]));
console.log({ car, median, error });
writeFileSync(
  dir + '/' + car + '-holdout.json',
  JSON.stringify({ car, runs, median, error }, null, 2) + '\n',
);
assert(runs.every((r) => r.pass) && Math.abs(error) <= 3);
