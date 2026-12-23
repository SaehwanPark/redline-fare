import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { evidence, budget, controls } from './competition-evidence.mjs';
import { raceLog, oneMakeChecks, tracks } from './competition-results.mjs';

evidence('races', (data) => {
  oneMakeChecks(data);
  const prior = JSON.parse(gunzipSync(readFileSync('docs/data/competition/battles.json.gz')));
  let earlier = 0,
    same = 0;
  for (const [key, old] of Object.entries(prior)) {
    if (!key.startsWith('battles/') && key !== 'swaps') continue;
    const current = data['adjacent/' + key];
    assert.equal(current.input, old.input);
    assert.equal(current.rounds.length, old.rounds.length);
    for (const [i, round] of current.rounds.entries()) {
      const before = old.rounds[i];
      for (const k of ['changes', 'speeds', 'contacts', 'result', 'ticks', 'maxStop', 'leader'])
        assert.deepEqual(round[k], before[k]);
      for (const j of [0, 1]) {
        assert(Math.abs(round.finish[j] - before.finish[j]) < 1e-5);
        assert(Math.abs(round.times[j] - before.times[j]) < 1e-5);
        const prev = before.gateLog.filter(([, slot]) => slot === j);
        const after = round.gateLog.filter(([, slot]) => slot === j);
        assert.equal(after.length, prev.length);
        for (const [index, [t, , gate]] of after.entries()) {
          assert.equal(gate, prev[index][2]);
          const delta = prev[index][0] - t;
          assert(delta === 0 || delta === 1);
          if (key !== 'swaps') {
            if (delta) earlier++;
            else same++;
          }
        }
      }
    }
  }
  console.log({ earlier, same });
  for (const [i, report] of data['adjacent/moves'].reports.entries()) {
    const old = prior.moves.reports[i];
    for (const k of ['hash', 'winner', 'decision', 'clear', 'ticks', 'contacts'])
      assert.deepEqual(report[k], old[k]);
  }
  for (const id of tracks) {
    for (const model of ['idr', 'one', 'evo']) {
      const r = data['energy/' + [model, id, 71].join('-')];
      assert.equal(r.model, model);
      raceLog(r, id, 5, 71, 4);
      assert(r.energy.every((e) => e.length === 6));
      console.log(
        id,
        model,
        r.ticks,
        r.contacts.length,
        Math.min(...r.energy.map((e) => e.at(-1)[1])),
      );
    }
  }
  for (const backend of ['webgpu', 'webgl2']) {
    const { rows } = data[backend + '-race'];
    controls(rows);
    controls(data['adjacent/' + backend + '-battle'].rows);
    for (const row of rows) {
      assert(row.speed > 0 && row.laps >= 1 && row.laps <= 5);
      assert.match(row.reason, row.device === 'mouse' ? /미완주|DNF/ : /실격|DSQ/);
    }
    const { expected, times, rank, errors, stats } = data[backend + '-finish'];
    assert.deepEqual(errors, []);
    assert.deepEqual(times, expected.times);
    assert.equal(times.length, 4);
    assert.equal(rank, expected.rank);
    assert(stats.calls <= 100 && stats.frames > 0);
    const perf = data['budget/' + backend];
    const s = perf.summary;
    assert.equal(s.grid, 4);
    assert(!s.night && !s.battle);
    assert.deepEqual(s.opening, [0, 0, 0, 0]);
    assert.deepEqual(s.cars, Array(4).fill(s.inputs));
    budget(perf, backend);
  }
});
