import assert from 'node:assert/strict';
import { Battle, battleGrid } from '../../src/core/competition/battle';
import { HeadlessSimulation } from '../../src/core';
import { circuitLayout, reverseRoute, type Track } from '../../src/shared/circuit/track';
import { readTrack } from '../legends/run';
import { VEHICLE_PRESETS } from '../../src/shared/presets';
import type { BattleSetup } from '../../src/shared/circuit/battle';

const down = readTrack('haruna');
async function play(track: Track, rule: BattleSetup['rule'], leader: 0 | 1, wait: boolean) {
  const seed = 71,
    route = { from: 0, to: 550, name: 'Start' };
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, battleGrid(track, route)),
    seed,
    drivingMode: 'Sport',
  });
  try {
    const game = new Battle(
      sim,
      track,
      route,
      sim.getPreset(),
      'Sport',
      { rule, leader, route: 0 },
      seed,
      track.closed ? undefined : VEHICLE_PRESETS.ff_compact,
    );
    assert.equal(game.clean, undefined);
    const { judge, field, progress } = game;
    const me = field.cars[0]!;
    let fast = 0;
    while (judge.racing && game.ticks < 25000) {
      const input =
        judge.started && progress[0]!.finish < 0 ? me.driver.drive(field.cars, 0) : me.driver.input;
      game.step(input);
      if (!wait && game.settle(24)) fast++;
    }
    assert(!judge.racing && progress[0]!.finish > 0);
    if (wait) assert(progress[1]!.finish > 0);
    else if (judge.winner === 0 && judge.decision === 'pass')
      assert.equal(game.ticks, Math.ceil(progress[0]!.finish));
    const result = {
      first: progress[0]!.finish,
      winner: judge.winner,
      reason: judge.decision,
      decidedAt: judge.decidedAt,
    };
    if (judge.decision === 'swap') {
      for (let i = 0; i < 150; i++) game.step(me.driver.input);
      assert.equal(judge.round, 2);
      assert.equal(judge.leader, 1 - leader);
    }
    game.restart();
    assert(judge.racing && judge.round === 1 && judge.leader === leader && !game.waiting);
    return { result, fast };
  } finally {
    sim.dispose();
  }
}
let n = 0,
  batches = 0;
for (const track of [readTrack('gp'), down, reverseRoute(down)])
  for (const leader of [0, 1] as const)
    for (const rule of ['classic', 'breakaway'] as const) {
      const on = await play(track, rule, leader, true);
      const off = await play(track, rule, leader, false);
      assert.deepEqual(on.result, off.result);
      n++;
      batches += off.fast;
    }
assert(batches > 0);
console.log(n, 'pairs matched,', batches, 'finish batches');
