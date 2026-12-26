import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { oneMake } from '../../src/core/competition/race';
import { standardLaps } from '../../src/shared/circuit/race';
import { parseSetup, courses, circuitPreset } from '../../src/shared/circuit/setup';
import { carGroup, isCar, carId } from '../../src/shared/fleet';
import { readTrack } from '../legends/run';
import { sourceRevision } from '../headless/revision';
import { runRace } from './race-run';

const [model, course, seedText] = process.argv.slice(2);
const id = courses.find((c) => c.id === course)!.id;
const seed = Number(seedText);
assert(isCar(model));
const setup = parseSetup({
  id,
  group: carGroup(model),
  sport: model,
  car: model,
  legend: model,
});
const preset = circuitPreset(setup),
  track = readTrack(id);
assert.equal(model, carId(preset));
const laps = process.argv.includes('--five') ? 5 : standardLaps[id];
const trial = { track, entries: oneMake(track, preset, 'Sport'), seed, laps };
const { controls, report } = await runRace(trial);
if (!process.argv.includes('--trial'))
  assert.deepEqual((await runRace(trial, controls)).report, report);
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/30/races';
mkdirSync(dir, { recursive: true });
writeFileSync(
  dir + '/' + [model, id, seed].join('-') + '.json',
  JSON.stringify({ revision: sourceRevision(), model, ...report }),
);
console.log(model, id, seed, laps, report.rank, report.contacts.length, report.ticks);
