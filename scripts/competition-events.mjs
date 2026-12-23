import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { evidence, controls, budget } from './competition-evidence.mjs';
import { laps, raceLog, seeds } from './competition-results.mjs';

const same = (a, b) => assert.deepEqual(a, b);
const schedule = ['gp', 'south', 'north'];
const scores = [10, 6, 4, 2];
const roster = [
  ['ff_compact', 'gp', 'brake'],
  ['fr_coupe', 'south', 'corner'],
  ['rr_classic', 'gp', 'defend'],
  ['gt2', 'north', 'speed'],
  ['gt3', 'south', 'steady'],
];
function verifyTable(heats, table) {
  const standings = [0, 1, 2, 3].map((slot) => {
    const ranks = heats.map((h) => h.ranks[slot]);
    const earned = ranks.map((rank, i) => {
      if (!rank) return 0;
      const n = heats[i].ranks.filter((x) => x === rank).length;
      return scores.slice(rank - 1, rank - 1 + n).reduce((s, x) => s + x, 0) / n;
    });
    const points = earned.reduce((s, x) => s + x, 0);
    return {
      slot,
      points,
      wins: ranks.filter((r) => r === 1).length,
      last: ranks.at(-1),
      scores: earned,
    };
  });
  const ahead = (a, b) =>
    a.points > b.points ||
    (a.points === b.points &&
      (a.wins > b.wins || (a.wins === b.wins && (a.last || 5) < (b.last || 5))));
  const official = standings
    .map((row) => ({ ...row, rank: 1 + standings.filter((other) => ahead(other, row)).length }))
    .sort((a, b) => a.rank - b.rank);
  if (table) same(table, official);
  return official;
}
function cups(data) {
  let count = 0,
    contacts = 0,
    ticks = 0;
  for (const model of ['ff_compact', 'idr'])
    for (const seed of seeds) {
      const r = data['crown-' + model + '-' + seed];
      same([r.model, r.seed, r.rounds.length, r.heats.length], [model, seed, 3, 3]);
      for (const [i, id] of schedule.entries()) {
        const { report, points } = r.rounds[i];
        const { hits } = raceLog(report, id, laps[id], seed, 4);
        contacts += hits;
        ticks += report.ticks;
        count++;
        same({ id, ranks: report.rank, times: report.finish }, r.heats[i]);
        verifyTable(r.heats.slice(0, i + 1), points);
      }
      console.log(
        model,
        seed,
        r.rounds.at(-1).points.map((s) => s.slot + '=' + s.points),
      );
    }
  console.log({ count, contacts, ticks });
  const { single, total, joint, byWins, byLast } = data.scores;
  same([single, total, joint, byWins, byLast], [150, 150 ** 3, 77476, 342108, 437892]);
  const { events, table } = data.withdraw;
  same(
    events.map((r) => r.heat.id),
    schedule,
  );
  same(
    events.map((r) => r.heat.times[0]),
    ['retire', 'recovery', 'retire'],
  );
  for (const { heat, at, end } of events) {
    same([...heat.ranks].sort(), [0, 1, 2, 3]);
    same(heat.ranks[0], 0);
    const times = heat.times.slice(1);
    same(
      heat.ranks.slice(1),
      times.map((t) => 1 + times.filter((x) => x < t).length),
    );
    assert(at < end);
  }
  verifyTable(
    events.map((r) => r.heat),
    table,
  );
}
function challenges(data) {
  const stats = roster.map(([model]) => ({
    model,
    actions: [0, 0],
    contacts: 0,
    pass: 0,
    breakaway: 0,
    unlocks: 0,
    swaps: 0,
  }));
  let ticks = 0;
  for (const seed of seeds) {
    const r = data['rivals-' + seed];
    same([r.seed, r.attempts.length], [seed, 30]);
    for (const leader of [0, 1])
      for (const [i, entry] of roster.entries()) {
        const start = 15 * leader + 3 * i;
        const trial = r.attempts.slice(start, start + 3);
        const statsRow = stats[i];
        for (const [j, test] of trial.entries()) {
          const win = j > 0;
          same([test.model, test.id, test.style.specialty], entry);
          same([test.rival, test.seed, test.leader, test.win], [i, seed, leader, win]);
          same([test.previous, test.cleared], [j === 2 ? i + 1 : i, win ? i + 1 : i]);
          const { reason, round, winner } = test.result;
          same([test.result.rival, test.result.leader, winner], [i, leader, win ? 0 : 1]);
          assert(['pass', 'breakaway'].includes(reason));
          same(test.rounds.length, round - 1);
          const front = round % 2 ? leader : 1 - leader;
          if (reason === 'pass') {
            same(winner, 1 - front);
            same(test.held, 120);
          } else {
            same(winner, front);
            assert(test.finish[front] > 0);
            const finish = test.finish[1 - front];
            if (finish >= 0) assert(finish - test.finish[front] >= 360);
          }
          assert(test.maxStop < 1200 && test.marks.length > 0);
          for (const [, , rear, other] of test.contacts) same([rear, other], [2, 1]);
          for (const key of ['input', 'history']) assert.match(test[key], /^[0-9a-f]{64}$/);
          if (test.hits) assert(test.strength > 0 && test.sample > 0 && test.sample <= test.ticks);
          statsRow.actions[leader] += test.hits;
          statsRow.contacts += test.contacts.length;
          statsRow[reason]++;
          statsRow.swaps += round - 1;
          statsRow.unlocks += test.cleared - test.previous;
          ticks += test.ticks;
        }
        same(trial[1].history, trial[2].history);
        same(trial[1].input, trial[2].input);
        assert(trial.some((t) => t.hits > 0));
      }
  }
  for (const row of stats) same([row.pass + row.breakaway, row.unlocks], [18, 6]);
  console.log('challenges', ticks, stats);
}
function browser(data) {
  for (const backend of ['webgpu', 'webgl2']) {
    const rows = data[backend + '-events'].rows;
    controls(rows);
    for (const r of rows) {
      same(r.saved, r.device === 'mouse' ? 0 : 2);
      same(r.retried, r.device === 'mouse');
      same(r.leader, r.language === 'ko' ? 0 : 1);
      assert.match(r.score, /\+0.*P4/);
    }
    const { races, matches, errors, final, recovered, raw, fresh } = data[backend + '-tour'];
    same(errors, []);
    same(fresh, { crown: null, rivals: { cleared: 0, last: [] } });
    same([races.length, matches.length], [3, 5]);
    const heats = [];
    for (const [i, r] of races.entries()) {
      same(r.heat.id, schedule[i]);
      same(r.heat, final.crown.heats[i]);
      same(
        r.heat.ranks,
        r.heat.times.map((t) => 1 + r.heat.times.filter((x) => x < t).length),
      );
      heats.push(r.heat);
      same(
        r.values,
        verifyTable(heats).map((s) => String(s.points)),
      );
      assert(r.stats.calls <= 100 && r.stats.frames > 0);
    }
    same(final.rivals.cleared, 5);
    same(
      matches.map((m) => m.result),
      final.rivals.last,
    );
    for (const [i, m] of matches.entries()) {
      same([m.result.rival, m.result.winner], [i, 0]);
      assert(m.unlocked && m.stats.calls <= 100 && m.stats.frames > 0);
    }
    assert.match(recovered, /4\s*\/\s*5/);
    const records = raw.map((s) => JSON.parse(s)).sort((a, b) => b.sequence - a.sequence);
    same(
      records.map((r) => r.sequence),
      [9, 8],
    );
    same(records[0].results, final);
    same(records[1].results.rivals.cleared, 4);
    console.log(
      backend,
      verifyTable(heats).map((s) => [s.slot, s.points]),
      races.map((r) => r.stats.calls),
      matches.map((m) => m.stats.calls),
    );
  }
}
function adjacent(data) {
  const prior = JSON.parse(gunzipSync(readFileSync('docs/data/competition/grids.json.gz')));
  let n = 0;
  for (const [key, row] of Object.entries(prior)) {
    if (!/^(grids|adjacent\/(races|battles))\//.test(key)) continue;
    const next = data['regression/' + key.replace('adjacent/', '')];
    const { revision, ...old } = row;
    assert(revision && next?.revision, key);
    same({ ...next, revision: undefined }, { ...old, revision: undefined });
    n++;
  }
  same(n, 333);
  for (const backend of ['webgpu', 'webgl2'])
    for (const name of ['grid', 'race', 'battle'])
      controls(data['regression/' + backend + '-' + name].rows);
  console.log('adjacent', n);
}
evidence('events', (data) => {
  cups(data);
  challenges(data);
  browser(data);
  adjacent(data);
  for (const backend of ['webgpu', 'webgl2']) {
    const p = data['budget/' + backend];
    same([p.summary.grid, p.summary.night, p.summary.battle], [8, false, false]);
    same(p.summary.cars, Array(8).fill(p.summary.ticks));
    assert(p.summary.metres > 4000);
    budget(p, backend);
  }
});
