import assert from 'node:assert/strict';
import { evidence } from './competition-evidence.mjs';
import { tracks, laps, raceLog } from './competition-results.mjs';

const root = process.argv[2];
const changes = [];
for (const step of ['before', 'after']) {
  evidence(
    'passing-' + step,
    (data) => {
      let hits = 0,
        changesOfPlace = 0;
      const roster = [];
      for (const id of tracks)
        for (const level of ['Rookie', 'Club', 'Pro', 'Expert'])
          for (let i = 0; i < 3; i++) {
            const seed = 71 + i;
            const r = data[[id, 6, level, seed, i].join('-')];
            const result = raceLog(r, id, laps[id], seed, 6);
            roster.push([r.id, r.seed, r.entrants, r.config, r.launch]);
            hits += result.hits;
            changesOfPlace += r.ranks.length - 1;
          }
      console.log(step, roster.length, hits, changesOfPlace);
      changes.push({ roster, hits, changesOfPlace });
    },
    root && root + '/' + step,
  );
}
const [before, after] = changes;
assert.deepEqual(after.roster, before.roster);
assert(after.hits < before.hits && after.changesOfPlace >= before.changesOfPlace);
