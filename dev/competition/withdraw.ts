import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core';
import { Race } from '../../src/core/competition/race';
import { raceGrid } from '../../src/core/competition/grid';
import { eventSetup } from '../../src/shared/circuit/events';
import {
  calendar,
  finishHeat,
  advanceCrown,
  newCrown,
  nextHeat,
  standings,
} from '../../src/shared/circuit/championship';
import { circuitLayout } from '../../src/shared/circuit/track';
import { readTrack } from '../legends/run';
import { sourceRevision } from '../headless/revision';

const seed = 71;
async function drive(batch: number) {
  let series = newCrown('ff_compact', seed);
  const events = [];
  for (const id of calendar) {
    const track = readTrack(id);
    const r = nextHeat(series)!.contest;
    const entries = raceGrid(track, eventSetup(id, series.model), r);
    const sim = await HeadlessSimulation.create({
      layout: circuitLayout(track, entries[0]!.start),
      drivingMode: 'Sport',
      seed,
    });
    try {
      sim.loadPreset(entries[0]!.preset, true);
      const race = new Race(sim, track, entries, r.laps, seed);
      const pilot = race.field.cars[0]!.driver;
      assert.throws(() => race.settle(1));
      if (id !== 'gp') for (let t = 0; t < 1800; t++) race.step(pilot.drive(race.field.cars, 0));
      const reason = id === 'south' ? 'recovery' : 'retire';
      race.withdraw(reason);
      const at = race.ticks;
      assert.equal(race.board.pending, 3);
      while (race.settle(batch)) assert(race.ticks < 240000);
      const heat = finishHeat(id, race.board);
      assert.equal(heat.times[0], reason);
      assert.deepEqual([...heat.ranks].sort(), [0, 1, 2, 3]);
      assert.equal(race.field.cars[0]!.state.tick, at);
      assert.equal(race.settle(batch), 0);
      assert.deepEqual(finishHeat(id, race.board), heat);
      series = advanceCrown(series, heat);
      events.push({ at, end: race.ticks, heat });
      race.restart();
      assert(!race.field.cars[0]!.withdrawn);
      assert.equal(race.board.pending, 4);
      for (let t = 0; t < 480; t++) race.step(pilot.drive(race.field.cars, 0));
      assert.equal(race.field.cars[0]!.state.tick, 120);
    } finally {
      sim.dispose();
    }
  }
  const table = standings(series);
  assert.equal(table.at(-1)!.points, 0);
  assert.equal(
    table.reduce((sum, r) => sum + r.points, 0),
    60,
  );
  return { events, table };
}
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/32/test';
mkdirSync(dir, { recursive: true });
const data = await drive(500);
assert.deepEqual(await drive(97), data);
console.log(data);
writeFileSync(
  dir + '/withdraw.json',
  JSON.stringify({ revision: sourceRevision(), seed, ...data }),
);
