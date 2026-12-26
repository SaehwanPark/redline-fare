import { lineUp } from '../../src/data/circuit-grid';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { sourceRevision } from '../headless/revision';
import { readTrack } from '../legends/run';
import {
  gridSizes,
  formats,
  positions,
  starts,
  models,
  raceChoice,
  sharedLimit,
} from '../../src/shared/circuit/grid';
import { courses, parseSetup } from '../../src/shared/circuit/setup';
import { levels } from '../../src/shared/circuit/difficulty';
import { raceGrid } from '../../src/core/competition/grid';
import { isVehicleId } from '../../src/shared/presets';
import { carGroup, isCar } from '../../src/shared/fleet';
import { runRace } from './race-run';
const [course, size, name, seedText, variantText] = process.argv.slice(2);
const c = courses.findIndex((t) => t.id === course);
const id = courses[c]!.id;
const count = gridSizes.find((n) => n === Number(size))!;
const l = levels.findIndex((s) => s === name);
const n = gridSizes.indexOf(count);
const seed = Number(seedText);
const variant = Number(variantText);
const level = levels[l]!;
assert(level && count);
const trial = process.argv.includes('--trial');
const track = readTrack(id);
const index = ((c * 4 + n) * 4 + l) * 3 + variant;
const model = models[(index * 5) % models.length]!;
assert(isCar(model));
const setup = parseSetup({
  id,
  car: model,
  legend: model,
  group: carGroup(model),
  sport: model,
});
const config = raceChoice(id);
config.seed = seed;
config.count = count;
config.level = level;
config.format = formats[(c + n + l + variant) % 3]!;
config.start = starts[(l + n + c + variant) % 2]!;
config.position = positions[(l + n + c + variant * 2) % 4]!;
const cars = models.filter((m) => isVehicleId(m) !== isVehicleId(model));
config.opponents = Array.from({ length: count - 1 }, (_, i) =>
  i % 2 ? models[(index + i * 3) % models.length]! : cars[(index + i) % cars.length]!,
);
const entrants = lineUp(setup, config);
const entries = raceGrid(track, setup, config);
const limit = sharedLimit(entrants);
const spec = { track, entries, laps: config.laps, seed };
console.log({ config, entrants });
const { controls, report } = await runRace(spec);
if (!trial) assert.deepEqual((await runRace(spec, controls)).report, report);
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/31/grids';
mkdirSync(dir, { recursive: true });
writeFileSync(
  dir + '/' + [id, count, level, seed, variant].join('-') + '.json',
  JSON.stringify({ revision: sourceRevision(), config, entrants, limit, ...report }),
);
console.log(
  id,
  count,
  level,
  seed,
  variant,
  config.format,
  config.start,
  config.position,
  report.rank,
  report.ticks,
  report.contacts.length,
);
