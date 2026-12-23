import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { gunzipSync } from 'node:zlib';
import { read, sha } from './art-camera-views.mjs';
import { packed } from './art-water-strikes.mjs';
import {
  archive,
  backends,
  roads,
  courses,
  inputs,
  manifest,
  evidence,
  served,
} from './legends-proof.mjs';

const headless = packed(join(archive, 'headless.json.gz'));
assert.equal(headless.zip, manifest.zip);
const runs = headless.results.rows;
function capture(dir) {
  const legends = [],
    legacy = [],
    restored = [];
  for (const backend of backends) {
    for (const { car, id, device, seed } of runs) {
      const regular = seed === 731;
      const name = [car, id, regular ? device : seed, backend].join('-');
      legends.push(read(dir, regular ? 'production-laps' : 'limit-replay', name + '.json'));
    }
    for (const id of courses)
      for (const car of roads)
        for (const input of inputs) {
          const device = input === 'analog' ? 'pad' : input;
          const folder = join(dir, 'legacy-laps', [id, car, device, backend].join('-'));
          const prefix = backend === 'webgpu' ? 'gpu' : 'gl';
          const { samples, ...record } = read(folder, prefix + '.json');
          assert(samples.length > 0);
          const data = gunzipSync(readFileSync(join(folder, device + '.f64.gz')));
          assert.equal(data.length, 24 * record.frames);
          legacy.push({ ...record, input: sha(data) });
        }
    restored.push(read(dir, 'v3', backend + '-restored.json'));
  }
  const starts = courses.flatMap((id) =>
    read(dir, 'v3', id + '.json').map(({ entry: { ticks, input, axes, poses } }) => {
      const bytes = Buffer.from(axes, 'base64');
      assert.equal(sha(bytes), input);
      assert.equal(bytes.length, ticks * 24);
      return { ticks, input, poses };
    }),
  );
  return { legends, legacy, restored, starts, baseline: read(dir, 'v3', 'roads.json') };
}

function compare(row, r, backend) {
  const { car, id, device, seed, match } = r;
  const regular = seed === 731;
  assert.equal(row.backend, backend);
  assert.equal(row.car, car);
  assert.equal(row[regular ? 'device' : 'seed'], regular ? device : seed);
  assert.equal(row.input, regular ? match.axes : r.input);
  assert.equal(
    row.key,
    regular ? match.key : 'redline-fare:lap:north:1:4:legends:' + car + ':1:Sport:keyboard:100:75',
  );
  served(row, ['circuits/' + id + '.json', 'circuits/ghosts/' + id + '-' + car + '.bin']);
  const { observed: o, stored: s } = row;
  assert.equal(o.poses, r.poses);
  assert.equal(o.ticks, r.ticks);
  assert.equal(o.valid, regular ? 5 : 1);
  assert.equal(o.errors, 0);
  assert.deepEqual(
    o.times,
    r.results.map((v) => v.time),
  );
  assert.deepEqual(
    o.sectors,
    r.results.map((v) => v.splits),
  );
  assert(o.ghostTicks > 0.7 * r.ticks);
  const best = r.results.find((v) => v.time === Math.min(...o.times));
  assert.equal(s.time, best.time);
  assert.deepEqual(s.splits, best.splits);
  assert.equal(s.trace, r.trace);
  assert(s.bytes > 0);
  if (regular) {
    assert.equal(row.id, id);
    assert.equal(row.expectedPoses, r.poses);
    assert.equal(s.ghost, match.ghost);
    assert.equal(row.stats.frames, Math.ceil(r.ticks / 2));
    assert(row.stats.calls > 0 && row.stats.calls <= 100);
  }
}

function check({ legends, legacy, restored, starts, baseline }) {
  assert.equal(legends.length, 120);
  assert.equal(legacy.length, 144);
  assert.equal(restored.length, 2);
  assert.equal(starts.length, 24);
  assert.equal(baseline.revision, '298b6f05abce9515a2ca8025327fde7881c6d733');
  assert.equal(baseline.rows.length, 72);
  for (const [i, r] of runs.entries()) {
    compare(legends[i], r, 'webgpu');
    compare(legends[i + 60], r, 'webgl2');
    assert.deepEqual(legends[i].observed, legends[i + 60].observed);
    assert.deepEqual(legends[i].stored, legends[i + 60].stored);
  }
  const keys = new Map();
  for (const [i, b] of legacy.entries()) {
    served(b, ['circuits/' + b.id + '.json']);
    assert(b.key.includes(':' + b.id + ':1:3:' + b.car + ':Sport:0:0:0:0:'));
    assert.equal(b.hz, b.device === 'pad' ? 40 : 60);
    assert(b.inputHz === b.hz && b.frames === Math.round(b.simulated * b.hz));
    assert.equal(b.laps.length, 1);
    assert.equal(b.laps[0], b.best);
    assert.equal(b.observed.ticks, b.frames * (120 / b.hz));
    assert.equal(b.observed.poses, b.expectedPoses);
    assert.match(b.expectedPoses, /^[0-9a-f]{64}$/);
    assert.equal(b.observed.errors, 0);
    assert.equal(b.observed.valid, 1);
    assert.deepEqual(b.observed.times, b.laps);
    assert.deepEqual(b.observed.sectors, [b.splits]);
    assert.deepEqual(baseline.rows[i % 72], {
      id: b.id,
      car: b.car,
      device: b.device,
      key: b.key,
      ticks: b.observed.ticks,
      poses: b.observed.poses,
      input: b.input,
      lap: b.lapSha256,
      ghost: b.ghostSha256,
      best: b.best,
    });
    assert(b.calls > 0 && b.calls <= 100);
    assert(b.ghostBytes > 0 && b.splits.length === 3);
    keys.set([b.id, b.car, b.device, b.backend].join('/'), b);
  }
  for (const id of courses)
    for (const car of roads)
      for (const d of ['pad', 'keyboard', 'mouse']) {
        const [a, b] = backends.map((k) => keys.get([id, car, d, k].join('/')));
        assert(a && b);
        for (const name of [
          'input',
          'expectedPoses',
          'key',
          'laps',
          'splits',
          'frames',
          'ghostBytes',
          'ghostSha256',
          'lapSha256',
          'observed',
        ])
          assert.deepEqual(a[name], b[name]);
      }
  const previous = courses.flatMap((id) => read('docs/data/legends/legacy', id + '.json'));
  const between = runs.find((r) => r.car === 'evo' && r.id === 'gp' && r.device === 'keyboard')
    .results[0];
  for (const [i, r] of restored.entries()) {
    served(
      r,
      courses.map((id) => 'circuits/' + id + '.json'),
    );
    assert.equal(r.backend, backends[i]);
    assert.equal(r.unchanged, 24);
    assert.equal(r.checked.length, 24);
    assert.deepEqual(r.back, r.checked[0]);
    assert.equal(r.legend.time, between.time);
    assert.deepEqual(r.legend.splits, between.splits);
    for (const [j, item] of r.checked.entries()) {
      const p = previous[j];
      assert(item.key.includes(':' + p.id + ':1:3:' + p.car + ':Sport:'));
      assert.equal(item.time, p.time);
      assert.equal(item.ghost, p.ghost);
      assert.equal(item.trace, p.trace);
      assert(item.elapsed >= 0 && item.elapsed <= 1 / 120);
      assert.deepEqual(item.entry, starts[j]);
      assert(item.entry.ticks > 0 && item.entry.ticks < p.ticks);
      for (const k of ['input', 'poses']) assert.match(item.entry[k], /^[a-f0-9]{64}$/);
    }
  }
  assert.deepEqual(restored[0].checked, restored[1].checked);
  assert.deepEqual(restored[0].legend, restored[1].legend);
  // The same physical inputs run on both backends. Count each tape once.
  const total = (records, value) => records.reduce((n, r) => n + value(r), 0);
  for (const id of courses) {
    const fixed = legends.filter((r) => r.backend === 'webgpu' && r.device && r.id === id);
    const road = legacy.filter((r) => r.backend === 'webgpu' && r.id === id);
    console.log(id, {
      legendLaps: total(fixed, (r) => r.observed.valid),
      legendTicks: total(fixed, (r) => r.observed.ticks),
      legendFrames: total(fixed, (r) => r.stats.frames),
      roadLaps: total(road, (r) => r.observed.valid),
      roadTicks: total(road, (r) => r.observed.ticks),
      roadFrames: total(road, (r) => r.frames),
    });
  }
  console.log({
    races: legends.filter((r) => r.device).length,
    validation: legends.filter((r) => r.seed).length,
    legacy: legacy.length,
    legacyTicks: baseline.rows.reduce((sum, r) => sum + r.ticks, 0),
    restored: 48,
    calls: Math.max(...legacy.map((r) => r.calls), ...legends.map((r) => r.stats?.calls ?? 0)),
  });
}
evidence(argv[2], 'browser-laps', capture, check);
