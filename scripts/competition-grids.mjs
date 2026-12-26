import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { evidence, controls } from './competition-evidence.mjs';
import { models, tracks, laps, raceLog, seeds, oneMakeChecks } from './competition-results.mjs';

// Historical grids use the medians they actually raced with. Validate both
// tables against their own solo laps, never against one another's inputs.
const table = JSON.parse(readFileSync('docs/data/competition/1.46.0-classes.json'));
const current = JSON.parse(readFileSync('src/data/generated/circuit-classes.json'));
const levels = ['Rookie', 'Club', 'Pro', 'Expert'];
const sizes = [2, 4, 6, 8];
const same = (a, b) => assert.deepEqual(a, b);
function validateTimes(read, roster, values) {
  const result = [];
  for (const id of tracks)
    for (const model of roster) {
      const times = levels.map((level) => {
        const run = values.map((seed) => {
          const r = read([model, id, level, seed].join('-'));
          same(
            [r.id, r.model, r.level, r.seed, r.rank, r.contacts],
            [id, model, level, seed, [1], []],
          );
          raceLog(r, id, 1, seed, 1);
          const [start, finish] = r.lines[0];
          assert(Math.abs(finish - start - r.lapTicks) < 1e-5);
          return r.lapTicks / 120;
        });
        return run.sort((a, b) => a - b)[1];
      });
      assert(times.every((x, i) => !i || x < times[i - 1]));
      result.push({ id, model, times });
    }
  return result;
}
function calibration(path, roster, timesByCourse) {
  const rows = JSON.parse(gunzipSync(readFileSync(path)));
  same(rows.length, roster.length * tracks.length * levels.length * 3);
  const revisions = new Set(rows.map((r) => r.revision));
  assert.equal(revisions.size, 1);
  const byName = new Map(rows.map((r) => [[r.model, r.id, r.level, r.seed].join('-'), r]));
  const computed = validateTimes((key) => byName.get(key), roster, [71, 607, 9001]);
  const options = [];
  for (const { id, model, times } of computed)
    for (const [i, level] of levels.entries()) {
      const medians = timesByCourse[id][level],
        target = times[i];
      same(medians[model], target);
      options.push(
        roster.filter(
          (m) => m !== model && medians[m] >= target * 0.95 && medians[m] <= target * 1.05,
        ).length,
      );
    }
  console.log(
    'class tables',
    ...revisions,
    rows.length,
    Math.min(...options),
    Math.max(...options),
  );
}
function tally(rows, get) {
  const totals = {};
  for (const row of rows) {
    const k = get(row);
    totals[k] = (totals[k] ?? 0) + 1;
  }
  return totals;
}
function uniform(rows, field, keys) {
  const report = tally(rows, (r) => r.config[field]);
  for (const k of keys) same(report[k], rows.length / keys.length);
  console.log(field, report);
}
function validateGrids(data) {
  const rows = [];
  let clearance = Infinity,
    longest = 0,
    maxError = 0,
    contacts = 0,
    finishers = 0,
    complete = 0,
    ticks = 0;
  const rolling = [];
  for (const id of tracks)
    for (const count of sizes)
      for (const level of levels)
        for (const [v, seed] of seeds.entries()) {
          const r = data['grids/' + [id, count, level, seed, v].join('-')];
          const cfg = r.config;
          same(
            [cfg.count, cfg.level, cfg.laps, cfg.seed, r.limit],
            [count, level, laps[id], seed, 5],
          );
          const { drift, hits } = raceLog(r, id, laps[id], seed, count);
          rows.push(r);
          ticks += r.ticks;
          finishers += count;
          complete += count * r.laps;
          contacts += hits;
          maxError = Math.max(drift, maxError);
          clearance = Math.min(r.clearance, clearance);
          longest = Math.max(r.maxStop, longest);
          const { entrants } = r;
          same(
            entrants.map((d) => d.place).sort(),
            Array.from({ length: count }, (_, i) => i),
          );
          const first = entrants[0];
          if (cfg.position !== 'draw')
            same(first.place, { front: 0, back: count - 1, middle: count / 2 }[cfg.position]);
          for (const [i, d] of entrants.entries()) {
            same(d.slot, i);
            same(d.median, table[id][level][d.model]);
            if (cfg.format === 'oneMake') same(d.model, first.model);
            if (cfg.format === 'class') assert(Math.abs(d.median / first.median - 1) <= 0.05);
            if (cfg.format === 'open' && i > 0) same(d.model, cfg.opponents[i - 1]);
            const [station, speed] = r.launch[i];
            same(entrants.filter((e) => r.launch[e.slot][0] > station).length, d.place);
            if (cfg.start === 'rolling') {
              assert(Math.abs(speed - 12) < 1);
              rolling.push(speed);
            } else same(speed, 0);
          }
        }
  uniform(rows, 'count', sizes);
  uniform(rows, 'level', levels);
  uniform(rows, 'format', ['oneMake', 'class', 'open']);
  uniform(rows, 'position', ['front', 'middle', 'back', 'draw']);
  uniform(rows, 'start', ['rolling', 'standing']);
  console.log(
    'draw',
    tally(
      rows.filter((r) => r.config.position === 'draw'),
      (r) => r.entrants[0].place + 1,
    ),
  );
  console.log({
    finishers,
    complete,
    ticks,
    contacts,
    clearance,
    longest,
    maxError,
    rolling: rolling.length,
    low: Math.min(...rolling),
    high: Math.max(...rolling),
  });
  for (const n of sizes) {
    const subset = rows.filter((r) => r.config.count === n);
    const count = subset.reduce((sum, r) => sum + raceLog(r, r.id, r.laps, r.seed, n).hits, 0);
    console.log(n, subset.length, count, Math.max(...subset.map((r) => r.maxStop)));
  }
}
function validateLimits(data) {
  let hits = 0;
  for (const model of models)
    for (const id of tracks) {
      const r = data['limits/' + model + '-' + id];
      same([r.limit, r.model], [5, model]);
      hits += raceLog(r, id, 5, 71, 2).hits;
      if (['idr', 'one', 'evo'].includes(model)) {
        for (const e of r.energy) assert(e.length === 6);
        console.log('five', model, id, Math.min(...r.energy.map((e) => e.at(-1)[1])));
      }
    }
  console.log('five lap contacts', hits);
  const { rows } = data.mixed;
  const expected = new Set();
  for (const id of tracks)
    for (const a of models.slice(0, 8))
      for (const b of models.slice(8)) {
        expected.add([id, a, b].join('/'));
        expected.add([id, b, a].join('/'));
      }
  for (const { id, rear, front, opening, log } of rows) {
    assert(expected.delete([id, rear, front].join('/')));
    assert(
      opening > 0 &&
        log.length &&
        log.every(([t, force, a, b]) => t > 0 && t <= 180 && force > 0 && Number.isFinite(a + b)),
    );
  }
  same(expected.size, 0);
  console.log('mixed contacts', rows.length);
}
calibration('docs/data/competition/classes.json.gz', models, table);
const fleet = Object.keys(current.gp.Pro);
assert.equal(fleet.length, 18);
calibration('docs/data/drive/57c/classes.json.gz', fleet, current);
evidence('grids', (data) => {
  const tested = validateTimes((k) => data['levels/' + k], ['ff_compact', 'idr'], seeds);
  for (const { id, model, times } of tested)
    console.log(
      id,
      model,
      times.map((t) => t.toFixed(3)),
    );
  validateGrids(data);
  validateLimits(data);
  oneMakeChecks(
    Object.fromEntries(
      Object.entries(data)
        .filter(([key]) => key.startsWith('adjacent/races/'))
        .map(([key, value]) => [key.slice('adjacent/'.length), value]),
    ),
  );
  let swaps = 0;
  for (const id of tracks)
    for (const section of [0, 1, 2, 3])
      for (const leader of [0, 1])
        for (const seed of seeds) {
          const b = data['adjacent/battles/' + [id, section, leader, seed].join('-')];
          same(
            [b.id, b.section, b.leader, b.seed, b.rounds.length],
            [id, section, leader, seed, 1],
          );
          const r = b.rounds[0];
          same(
            [r.result, r.times[1 - leader] - r.times[leader], r.leader, r.ticks],
            ['swap', 120, leader, Math.ceil(r.finish[leader])],
          );
          assert(r.maxStop < 1200);
          swaps++;
        }
  console.log('battle rounds', swaps);
  for (const backend of ['webgpu', 'webgl2']) {
    const rows = data[backend + '-grid'].rows;
    controls(rows);
    for (const r of rows) {
      same(r.count, 8);
      same(r.original, 'Comfort');
      same(r.mode, r.language === 'en' || r.format === 'class' ? 'Sport' : 'Comfort');
      assert(r.start === 'standing' ? r.kmh === 0 : r.kmh > 38 && r.kmh < 49);
    }
    controls(data[backend + '-race'].rows);
    controls(data['adjacent/' + backend + '-battle'].rows);
    for (const count of [4, 8]) {
      const finish = data[backend + (count === 4 ? '-finish' : '-mixed-finish')];
      same(finish.errors, []);
      same(finish.times.length, count);
      same(finish.times, finish.expected.times);
      same(finish.rank, finish.expected.rank);
      assert(finish.stats.calls <= 100);
    }
  }
});
