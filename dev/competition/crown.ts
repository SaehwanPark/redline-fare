import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { readTrack } from '../legends/run';
import { raceGrid } from '../../src/core/competition/grid';
import { CompetitionBook } from '../../src/competition-store';
import {
  calendar,
  newCrown,
  nextHeat,
  standings,
  type Heat,
  type Crown,
} from '../../src/shared/circuit/championship';
import { eventSetup } from '../../src/shared/circuit/events';
import { runRace, type RaceCase } from './race-run';
import { sourceRevision } from '../headless/revision';

const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/32/test';
mkdirSync(dir, { recursive: true });
const model = process.argv[2];
assert(model === 'ff_compact' || model === 'idr');
const seed = Number(process.argv[3]);
const store = new Map<string, string>();
const open = () =>
  new CompetitionBook(() => ({
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  }));
let book = open();
const rounds = [];
for (const id of calendar) {
  const series: Crown = book.results.crown ?? newCrown(model, seed);
  const next = nextHeat(series)!;
  assert.equal(next.id, id);
  const { contest } = next;
  const track = readTrack(id);
  const entries = raceGrid(track, eventSetup(id, series.model), contest);
  assert(
    entries.every((c) => (c.preset.track?.model ?? c.preset.id) === model && c.mode === 'Sport'),
  );
  const spec: RaceCase = { track, entries, seed: contest.seed, laps: contest.laps };
  const { controls, report } = await runRace(spec);
  assert.deepEqual((await runRace(spec, controls)).report, report);
  const heat: Heat = { id, times: report.finish, ranks: report.rank };
  assert(book.recordHeat(series, heat));
  const snapshot = book.results;
  const raw = [...store];
  assert(!book.recordHeat(series, heat));
  assert.deepEqual([...store], raw);
  book = open();
  assert.deepEqual(book.results, snapshot);
  assert.equal(book.notice, 'saved');
  assert(!book.recordHeat(book.results.crown!, heat));
  const points = standings(book.results.crown!);
  rounds.push({ report, points });
  console.log(
    model,
    seed,
    id,
    report.rank,
    points.map((p) => p.points),
  );
}
const crown = book.results.crown!;
assert.equal(nextHeat(crown), null);
writeFileSync(
  dir + '/crown-' + model + '-' + seed + '.json',
  JSON.stringify({
    revision: sourceRevision(),
    ...crown,
    rounds,
  }),
);
