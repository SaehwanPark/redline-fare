import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { RaceBoard } from '../../src/shared/circuit/race';
import {
  finishHeat,
  newCrown,
  standings,
  calendar,
  advanceCrown,
} from '../../src/shared/circuit/championship';
import { sourceRevision } from '../headless/revision';

function combinations() {
  const seen = new Set<string>();
  const rows = [];
  // A zero time is an unclassified car. Positive equal times share a place.
  for (let code = 0; code < 5 ** 4; code++) {
    const times = Array.from({ length: 4 }, (_, i) => Math.floor(code / 5 ** i) % 5);
    const ranks = times.map((t) => (t ? 1 + times.filter((x) => x > 0 && x < t).length : 0));
    if (seen.has(ranks.join())) continue;
    seen.add(ranks.join());
    const board = new RaceBoard(
      times.map((t, i) => ({
        gate: 1,
        distance: t ? 100 : 0,
        completed: t ? 1 : 0,
        finish: t || -1,
        fault: t ? null : i % 2 ? 'retire' : 'recovery',
      })),
      1,
    );
    const heats = calendar.map((id) => finishHeat(id, board));
    assert.deepEqual(heats[0]!.ranks, ranks);
    const awards = [10, 6, 4, 2];
    const points = [0, 0, 0, 0];
    for (const t of [1, 2, 3, 4]) {
      const group = times.map((v, j) => (v === t ? j : -1)).filter((i) => i >= 0);
      if (!group.length) continue;
      const total = awards.splice(0, group.length).reduce((a, b) => a + b, 0);
      for (const j of group) points[j] = total / group.length;
    }
    let series = newCrown('ff_compact');
    for (const heat of heats) {
      series = advanceCrown(series, heat);
      assert.equal(advanceCrown(series, heat), series);
    }
    rows.push({ ranks, heats, points });
  }
  return rows;
}

const rows = combinations();
assert.equal(rows.length, 150);
let total = 0,
  joint = 0,
  byWins = 0,
  byLast = 0;
const metrics = Array.from({ length: 4 }, () => ({ score: 0, wins: 0, place: 0 }));
const initial = newCrown('idr');
for (const a of rows)
  for (const b of rows)
    for (const c of rows) {
      const table = standings({ ...initial, heats: [a.heats[0]!, b.heats[1]!, c.heats[2]!] });
      for (let i = 0; i < 4; i++) {
        const d = metrics[i]!;
        d.score = a.points[i]! + b.points[i]! + c.points[i]!;
        d.wins = Number(a.ranks[i] === 1) + Number(b.ranks[i] === 1) + Number(c.ranks[i] === 1);
        d.place = c.ranks[i] || 5;
      }
      let firsts = 0;
      for (const r of table) {
        const d = metrics[r.slot]!;
        let position = 1;
        for (const other of metrics) {
          if (other.score > d.score + 1e-9) position++;
          else if (Math.abs(other.score - d.score) < 1e-9) {
            if (other.wins > d.wins) {
              position++;
              byWins++;
            } else if (other.wins === d.wins && other.place < d.place) {
              position++;
              byLast++;
            }
          }
        }
        if (r.rank !== position || Math.abs(r.points - d.score) > 1e-9 || r.wins !== d.wins)
          throw Error(JSON.stringify([a, b, c, table]));
        if (position === 1) firsts++;
      }
      if (firsts > 1) joint++;
      total++;
    }
const report = { revision: sourceRevision(), single: rows.length, total, joint, byWins, byLast };
console.log(report);
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/32/test';
mkdirSync(dir, { recursive: true });
writeFileSync(dir + '/scores.json', JSON.stringify(report));
