import assert from 'node:assert/strict';
import { HeadlessSimulation } from '../../src/core';
import { Race } from '../../src/core/competition/race';
import { raceGrid } from '../../src/core/competition/grid';
import { circuitLayout } from '../../src/shared/circuit/track';
import { eventSetup } from '../../src/shared/circuit/events';
import {
  finishHeat,
  standings,
  newCrown,
  advanceCrown,
} from '../../src/shared/circuit/championship';
import { gridSizes, raceChoice, startPlace, type RaceSetup } from '../../src/shared/circuit/grid';
import { readTrack } from '../legends/run';

const track = readTrack('gp');
const setup = eventSetup('gp', 'ff_compact');
async function run(r: RaceSetup, wait: boolean, retire = false) {
  const entries = raceGrid(track, setup, r);
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, entries[0]!.start),
    seed: r.seed,
    drivingMode: 'Sport',
  });
  try {
    sim.loadPreset(entries[0]!.preset, true);
    const game = new Race(sim, track, entries, 1, r.seed);
    const { field, board, progress } = game;
    const me = field.cars[0]!;
    while (game.countdown) game.step(me.driver.input);
    // Replay a lap of gate crossings, ending at each physical grid position.
    // Use actual tyres, traffic and interpolated timestamps through the line.
    game.ticks = 20000;
    for (const [slot, car] of field.cars.entries()) {
      const p = progress[slot]!;
      const s = car.loc.s;
      const steps = Math.ceil(track.length / 1.5);
      for (let i = 1; i <= steps; i++)
        p.advance(
          game.ticks - steps + i,
          (s + (track.length * i) / steps) % track.length,
          true,
          0.5,
        );
      assert.equal(p.gate, track.gates.filter((i) => track.points[i]!.s <= s).length);
      assert.equal(p.finish, -1);
    }
    if (retire) game.withdraw('retire');
    while (!game.results && game.ticks < 22000) game.step(me.driver.drive(field.cars, 0));
    assert(game.results);
    const rank = board.rank[0]!;
    assert.equal(rank, retire ? 0 : startPlace(r) + 1);
    const remaining = board.pending;
    assert.equal(remaining, retire ? r.count - 1 : r.count - rank);
    while (game.settling) {
      assert(board.nextFinisher > 0);
      game.settle(wait ? 1 : 64);
      assert.equal(board.rank[0], rank);
      assert(game.ticks < 23000);
    }
    assert.equal(board.nextFinisher, 0);
    assert(progress.every((p, i) => p.finish > 0 || (retire && i === 0 && p.fault === 'retire')));
    const table =
      r.count === 4
        ? standings(advanceCrown(newCrown('ff_compact'), finishHeat('gp', board))).map((row) => [
            row.slot,
            row.points,
          ])
        : null;
    return {
      remaining,
      rank,
      ticks: game.ticks,
      ranks: [...board.rank],
      times: progress.map((p) => p.fault ?? p.finish),
      table,
    };
  } finally {
    sim.dispose();
  }
}
for (const count of gridSizes)
  for (const position of ['front', 'middle', 'back', 'retire'] as const) {
    if (count === 2 && position === 'middle') continue;
    const r: RaceSetup = {
      ...raceChoice('gp'),
      count,
      start: 'rolling',
      position: position === 'retire' ? 'front' : position,
      laps: 1,
    };
    const on = await run(r, true, position === 'retire');
    const off = await run(r, false, position === 'retire');
    assert.deepEqual(on, off);
    console.log(JSON.stringify({ count, position, ...off }));
  }
