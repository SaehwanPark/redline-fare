import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { sourceRevision } from '../headless/revision';
import { readTrack } from '../legends/run';
import { lineUp } from '../../src/data/circuit-grid';
import { models, raceChoice, sharedLimit } from '../../src/shared/circuit/grid';
import { courses, parseSetup } from '../../src/shared/circuit/setup';
import { raceGrid } from '../../src/core/competition/grid';
import { carGroup, isCar } from '../../src/shared/fleet';
import { runRace } from './race-run';

const [model, course] = process.argv.slice(2);
assert(models.some((m) => m === model));
const id = courses.find((c) => c.id === course)!.id;
const track = readTrack(id);
assert(isCar(model));
const setup = parseSetup({
  id,
  car: model,
  legend: model,
  group: carGroup(model),
  sport: model,
});
const config = raceChoice(id);
config.count = 2;
config.level = 'Expert';
const limit = sharedLimit(lineUp(setup, config));
for (const laps of [0, 0.5, limit + 1, NaN])
  assert.throws(() => raceGrid(track, setup, { ...config, laps }), RangeError);
for (let k = 1; k <= limit; k++)
  assert.equal(raceGrid(track, setup, { ...config, laps: k }).length, 2);
config.laps = limit;
const entries = raceGrid(track, setup, config);
const spec = { track, entries, laps: limit, seed: 71 };
const { controls, report } = await runRace(spec);
if (!process.argv.includes('--trial'))
  assert.deepEqual((await runRace(spec, controls)).report, report);
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/31/limits';
mkdirSync(dir, { recursive: true });
writeFileSync(
  dir + '/' + [model, id].join('-') + '.json',
  JSON.stringify({ revision: sourceRevision(), model, limit, ...report }),
);
console.log(id, model, limit, report.rank, report.ticks, report.contacts.length);
