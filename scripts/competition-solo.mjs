import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { read, sha } from './art-camera-views.mjs';
import { packed } from './art-water-strikes.mjs';
import { backends, evidence, verified } from './competition-proof.mjs';
import { archive, manifest as previous } from './legends-proof.mjs';

const old = packed(join(archive, 'browser-laps.json.gz'));
assert.equal(old.zip, previous.zip);
const base = old.results;

function collect(dir) {
  const roads = base.legacy.map(({ id, car, device, backend }) => {
    const folder = join(dir, 'legacy-laps', [id, car, device, backend].join('-'));
    const { samples, ...row } = read(folder, backend === 'webgpu' ? 'gpu.json' : 'gl.json');
    const bytes = gunzipSync(readFileSync(join(folder, device + '.f64.gz')));
    assert.equal(bytes.length, row.frames * 24);
    assert(samples.length);
    return { ...row, input: sha(bytes) };
  });
  const legends = base.legends.map(({ id, seed, car, device, backend }) => {
    const suffix = [car, id ?? 'north', seed ?? device, backend].join('-');
    return read(dir, seed ? 'limit-replay' : 'production-laps', suffix + '.json');
  });
  return { roads, legends };
}

function same(row, ref, keys) {
  for (const k of keys)
    assert.deepEqual(
      row[k],
      ref[k],
      [ref.car, ref.id, ref.seed ?? ref.device, ref.backend, k].join('/'),
    );
}

function check({ roads, legends }, m) {
  assert.equal(roads.length, 144);
  assert.equal(legends.length, 120);
  const shared = ['car', 'backend', 'key', 'input', 'observed'];
  for (const [i, row] of roads.entries()) {
    verified(row, m, ['circuits/' + row.id + '.json']);
    same(row, base.legacy[i], [
      ...shared,
      'id',
      'device',
      'laps',
      'best',
      'splits',
      'expectedPoses',
      'ghostBytes',
      'ghostSha256',
      'lapSha256',
      'inputHz',
      'hz',
      'period',
      'frames',
      'simulated',
    ]);
    assert(row.key.includes(':' + row.id + ':1:3:' + row.car + ':Sport:0:0:0:0:'));
    assert(row.calls > 0 && row.calls <= 100 && row.wallSeconds > 0);
    assert.equal(row.observed.valid, 1);
    assert.equal(row.observed.errors, 0);
    assert.equal(row.observed.ticks, row.frames * (120 / row.hz));
    assert.equal(row.observed.poses, row.expectedPoses);
  }
  for (const [i, row] of legends.entries()) {
    const id = row.id ?? 'north';
    verified(row, m, [
      'circuits/' + id + '.json',
      'circuits/ghosts/' + id + '-' + row.car + '.bin',
    ]);
    const ref = base.legends[i];
    same(row, ref, [...shared, 'id', 'seed', 'device', 'stored', 'expectedPoses', 'target']);
    assert(row.key.includes(':' + id + ':1:4:legends:' + row.car + ':1:Sport:'));
    assert.equal(row.observed.valid, row.seed ? 1 : 5);
    assert.equal(row.observed.errors, 0);
    assert(row.observed.ghostTicks > row.observed.ticks * 0.7);
    if (!row.seed) {
      assert.equal(row.stats.frames, ref.stats.frames);
      assert.equal(row.observed.poses, row.expectedPoses);
      assert(row.stats.calls > 0 && row.stats.calls <= 100 && row.stats.seconds > 0);
    }
  }
  for (const group of [roads, legends]) {
    const half = group.length / 2;
    for (let i = 0; i < half; i++) {
      const a = group[i],
        b = group[i + half];
      assert.deepEqual([a.backend, b.backend], backends);
      same(a, b, [
        'id',
        'device',
        'car',
        'seed',
        'key',
        'input',
        'observed',
        'stored',
        'ghostSha256',
        'lapSha256',
      ]);
    }
  }
  for (const backend of backends) {
    const total = (rows) => {
      const subset = rows.filter((r) => r.backend === backend);
      const laps = subset.reduce((n, r) => n + r.observed.valid, 0);
      const ticks = subset.reduce((n, r) => n + r.observed.ticks, 0);
      return { runs: subset.length, laps, ticks };
    };
    const report = {
      road: total(roads),
      fixed: total(legends.filter((r) => r.device)),
      limits: total(legends.filter((r) => r.seed)),
    };
    assert.deepEqual(
      Object.values(report).map((s) => s.laps),
      [72, 225, 15],
    );
    console.log(backend, report);
  }
}
evidence('solo', collect, check);
