import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { read, sha } from './art-camera-views.mjs';
import { packed } from './art-water-strikes.mjs';
import { backends, evidence, served, verified } from './competition-proof.mjs';
import {
  archive,
  courses,
  legends as fixedModels,
  manifest as previous,
  roads as roadModels,
} from './legends-proof.mjs';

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
  const upgrades = courses.flatMap((id) =>
    backends.map((b) => read(dir, 'upgrade-roster', id + '-' + b + '.json')),
  );
  return { roads, legends, upgrades };
}

function same(row, ref, keys) {
  for (const k of keys)
    assert.deepEqual(
      row[k],
      ref[k],
      [ref.car, ref.id, ref.seed ?? ref.device, ref.backend, k].join('/'),
    );
}

// Each old site wrote thirteen records in one origin. Check the original
// bytes, those retained on retirement, and the replay loaded after reload.
function checkUpgrades(upgrades, m) {
  assert.equal(upgrades.length, courses.length * backends.length);
  for (const [i, r] of upgrades.entries()) {
    const id = courses[Math.floor(i / 2)],
      backend = backends[i % 2];
    assert.deepEqual([r.id, r.backend], [id, backend]);
    const track = 'circuits/' + id + '.json';
    served(r.original, previous, [track]);
    verified(r, m, [track]);
    assert.deepEqual(
      r.rows.map((s) => s.model),
      [...roadModels, ...fixedModels],
    );
    assert.equal(new Set(r.rows.map((s) => s.key)).size, 13);
    const stores = r.rows.map(({ key, record, ghost }) => ({ key, record, ghost }));
    assert.equal(r.before, sha(JSON.stringify(stores)));
    assert.equal(r.before, r.retired);
    assert.equal(r.before, r.after);
    assert.deepEqual(
      r.restored,
      r.rows.map((s) => s.ghost),
    );
    if (i % 2) assert.deepEqual(r.rows, upgrades[i - 1].rows);
    for (const s of r.rows) {
      assert.equal(s.fixed, fixedModels.includes(s.model));
      const ref = (s.fixed ? base.legends : base.legacy).find(
        (x) => x.id === id && x.car === s.model && x.device === 'keyboard' && x.backend === backend,
      );
      assert.equal(s.key, ref.key);
      assert.equal(s.time, ref.observed.times[0]);
      for (const digest of [s.input, s.record, s.ghost]) assert.match(digest, /^[a-f0-9]{64}$/);
      // The original Legends reference covers five laps. Here the old
      // browser writes the first, including its own protected storage key.
      if (s.fixed) assert(s.ticks > s.time * 120 && s.ticks < ref.observed.ticks);
      else {
        assert.equal(s.ticks, ref.observed.ticks);
        assert.equal(s.input, ref.input);
        assert.equal(s.ghost, ref.ghostSha256);
        assert.equal(s.record, ref.lapSha256);
      }
    }
  }
  console.log('1.40.1 restored records and ghosts', upgrades.length * 13);
}

function check({ roads, legends, upgrades }, m) {
  checkUpgrades(upgrades, m);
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
