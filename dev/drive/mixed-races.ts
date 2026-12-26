import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { raceGrid } from '../../src/core/competition/grid';
import { lineUp } from '../../src/data/circuit-grid';
import { eventSetup } from '../../src/shared/circuit/events';
import { sharedLimit } from '../../src/shared/circuit/grid';
import { carId } from '../../src/shared/fleet';
import { readTrack } from '../legends/run';
import { runRace } from '../competition/race-run';
import { mixedField } from './mixed-fields';

const { id, player, config, roster } = mixedField('mix-' + process.argv.slice(2).join('-'));
const { laps, seed, count } = config;
const track = readTrack(id),
  setup = eventSetup(id, player);
const limit = sharedLimit(lineUp(setup, config));
assert.equal(limit, 5);
assert.throws(() => raceGrid(track, setup, { ...config, laps: limit + 1 }), RangeError);
const entries = raceGrid(track, setup, config);
assert.deepEqual(
  entries.map((e) => carId(e.preset)),
  roster,
);
const options = { track, entries, laps, seed, useCarProfile: true };
const { controls, report } = await runRace(options);
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/drive/57c/grids';
mkdirSync(dir, { recursive: true });
const prefix = dir + '/' + id + '-' + count;
writeFileSync(prefix + '.f64.gz', gzipSync(controls));
const replay = await runRace(options, controls);
assert.deepEqual(replay.report, report);
assert.deepEqual(
  report.energy.map((a) => a.length),
  roster.map((c) => (['evo', 'one', 'idr'].includes(c) ? laps + 1 : 0)),
);
writeFileSync(prefix + '.json.gz', gzipSync(JSON.stringify({ roster, limit, ...report })));
console.log(id, count, laps, report.ticks, report.rank);
