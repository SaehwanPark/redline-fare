import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { legends, records, type Legend } from '../../src/shared/circuit/legends';

// Frozen before the first vehicle implementation in docs/legends-reference.md.
const gates: Record<Legend, number[][]> = {
  evo: [
    [272, 40],
    [146, 28],
    [19, 4],
    [369, 12],
    [9.85, 0.85],
  ],
  one: [
    [202, 30],
    [106, 21],
    [22, 4],
    [324, 26],
    [11.35, 1.3],
  ],
  idr: [
    [228, 34],
    [125, 24],
    [22, 4],
    [249, 20],
    [14.58, 1.65],
  ],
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
function measure(car: Legend, suffix: number | 'analog') {
  const seed = suffix === 'analog' ? 731 : suffix;
  const key = dir + '/' + car + '-north-' + suffix;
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
  const times: number[] = [0];
  const sectors = Array.from({ length: 21 }, () => ({
    min: Infinity,
    max: 0,
    throttle: 0,
    brake: 0,
    down: 0,
    count: 0,
  }));
  const rolling: { s: number; t: number }[] = [];
  const stride = 44;
  let sf = 0,
    sb = 0,
    sd = 0;
  for (let i = 0; i < data.length; i += stride) {
    if (data[i + 1] !== 1) continue;
    const s = data[i + 2]!,
      t = data[i + 3]!,
      v = data[i + 4]!;
    peak = Math.max(peak, v);
    if (s >= 2180 && s <= 2560 && v < f) {
      f = v;
      tf = t;
      sf = s;
    }
    if (s >= 3780 && s <= 4040 && v < b) {
      b = v;
      tb = t;
      sb = s;
    }
    if (s >= 17800 && s <= 20100 && v > d) {
      d = v;
      sd = s;
    }
    if (s >= 17797 && s <= 20103) rolling.push({ s, t });
    const bucket = sectors[Math.floor(s / 1000)]!;
    bucket.count++;
    bucket.min = Math.min(bucket.min, v);
    bucket.max = Math.max(bucket.max, v);
    bucket.throttle += Number(data[i + 6]! >= 0.95);
    bucket.brake += Number(data[i + 7]! > 0.1);
    bucket.down += (data[i + 11]! + data[i + 12]!) / 9.81;
    const next = times.length * 1000;
    if (s >= next) {
      const prior = data[i - stride + 2]!;
      times.push(t - (s - next) / (s - prior) / 120);
    }
  }
  assert.equal(times.length, 21);
  times.push(r.results[0].time);
  const kmTable = sectors.map((b, i) => ({
    start: i * 1000,
    seconds: times[i + 1]! - times[i]!,
    min: b.min,
    max: b.max,
    fullFraction: b.throttle / b.count,
    brakeFraction: b.brake / b.count,
    meanDownKgf: b.down / b.count,
  }));
  // The rolling time is piecewise linear in distance. Its minimum is at
  // the boundary or a breakpoint of *either* end of the 1000 m interval.
  const at = (s: number) => {
    let a = 0,
      b = rolling.length - 1;
    while (a + 1 < b) {
      const m = (a + b) >> 1;
      if (rolling[m]!.s < s) a = m;
      else b = m;
    }
    const l = rolling[a]!,
      h = rolling[b]!;
    assert(l.s <= s && s <= h.s && l.s < h.s);
    return l.t + ((s - l.s) / (h.s - l.s)) * (h.t - l.t);
  };
  let start = 0;
  function windowFrom(s: number) {
    if (s < 17800 || s > 19100) return;
    const delta = at(s + 1000) - at(s);
    if (delta < km) {
      km = delta;
      start = s;
    }
  }
  windowFrom(17800);
  windowFrom(19100);
  for (let k = 1; k < rolling.length; k++) {
    assert(rolling[k]!.s > rolling[k - 1]!.s);
    windowFrom(rolling[k]!.s);
    windowFrom(rolling[k]!.s - 1000);
  }
  const values = [f, b, tb - tf, d, km];
  const pass =
    (car !== 'evo' || Math.abs(peak / 369.4 - 1) <= 0.03) &&
    values.every((x, i) => Math.abs(x - gates[car][i]![0]!) <= gates[car][i]![1]!);
  return {
    seed,
    time: r.results[0].time,
    values,
    peak,
    pass,
    positions: [sf, sb, sd, start],
    times,
    kmTable,
  };
}
const runs = [14729, 58313, 91009].map((seed) => measure(car, seed));
// The control is a descriptive comparison at the completion pace. Keep
// it outside the three validation samples and their pass calculation.
const control = process.argv.includes('--control') ? measure(car, 'analog') : undefined;
const ordinary = control
  ? { seed: control.seed, time: control.time, kmTable: control.kmTable, times: control.times }
  : undefined;
const median = runs.map((r) => r.time).sort((a, b) => a - b)[1]!;
const error = 100 * (median / records[car] - 1);
console.table(runs.map((r) => [r.seed, r.time, ...r.values, r.peak, r.pass]));
console.log({ car, median, error });
writeFileSync(
  dir + '/' + car + '-holdout.json',
  JSON.stringify({ car, runs, median, error, ordinary }, null, 2) + '\n',
);
assert(runs.every((r) => r.pass) && Math.abs(error) <= 3);
