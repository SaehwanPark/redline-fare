import { guideProfile } from '../../src/data/guide-profile';
import { CornerGuide } from '../../src/shared/circuit/guide';
import { STOCK_ASSISTS } from '../../src/shared/driver-settings';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountainBattle } from '../../src/mountain-battle';
import { parseTrack, reverseRoute } from '../../src/shared/circuit/track';
import type { MountainSetup, MountainDuel } from '../../src/shared/mountain';

const track = parseTrack(JSON.parse(readFileSync('public/circuits/haruna.json', 'utf8')), 'haruna');
const seed = 41001;
export async function runRound(setup: MountainSetup, duel: MountainDuel) {
  const { sim, game } = await mountainBattle(
    setup.uphill ? reverseRoute(track) : track,
    setup,
    duel,
    seed,
  );
  try {
    const { field, progress, judge } = game;
    const player = field.cars[0]!,
      opponent = field.cars[1]!;
    assert.equal(player.spec.mountain?.id ?? player.spec.id, setup.car);
    assert.equal(opponent.spec.mountain?.id ?? opponent.spec.id, duel.opponent ?? setup.car);
    assert(!judge.started && progress[0]!.distance < 0 && progress[1]!.distance < 0);
    assert.equal(field.cars[duel.leader]!.state.tick, 120);
    assert.equal(field.cars[1 - duel.leader]!.state.tick, 0);
    const guide = new CornerGuide(
      field.track,
      true,
      guideProfile(player.spec, 'Sport', STOCK_ASSISTS),
      'safe',
    );
    let advice = 0,
      firstBrake = 0;
    const revision = sim.getPoseRevision();
    let rolling = 0,
      waits = 0;
    while (judge.decision === 'running' && game.ticks < 150000) {
      const control =
        judge.started && progress[0]!.finish < 0
          ? player.driver.drive(field.cars, 0)
          : player.driver.input;
      guide.update(player.loc, player.state.speedMs);
      if (guide.brake && guide.direction && !firstBrake) {
        firstBrake = game.ticks;
        advice = guide.targetKmh;
      }
      game.step(control);
      if (!judge.started) rolling++;
      if (judge.decision === 'running' && (progress[0]!.finish >= 0 || progress[1]!.finish >= 0))
        waits++;
      if (
        sim.getPoseRevision() !== revision ||
        !Number.isFinite(player.state.speedKmh + opponent.state.speedKmh)
      )
        throw Error('invalid state at ' + game.ticks);
    }
    const starts = progress.map((p) => p.start);
    const ends = progress.map((p) => p.finish);
    const interval = starts[1 - duel.leader]! - starts[duel.leader]!;
    console.log(
      setup.car,
      duel.opponent ?? 'same',
      setup.uphill ? 'up' : 'down',
      duel.rule,
      judge.decision,
      'ticks',
      game.ticks,
      'start gap',
      interval.toFixed(3),
      'finish',
      ends.map((t) => t.toFixed(3)),
      'wait',
      waits,
      'brake',
      firstBrake,
      advice,
      'faults',
      progress.map((p) => p.fault),
    );
    assert.equal(rolling + 1, Math.ceil(starts[1 - duel.leader]!));
    assert(interval > 0 && advice > 0);
    if (!duel.opponent) assert(Math.abs(120 - interval) < 0.01);
    assert(ends.every((t) => t > 0) && progress.every((p) => !p.fault) && waits > 0);
    assert(['swap', 'pass', 'breakaway'].includes(judge.decision));
    if (judge.decision === 'swap') {
      for (let i = 0; i < 150; i++) game.step(player.driver.input);
      assert.equal(judge.round, 2);
      assert.equal(judge.leader, 1 - duel.leader);
      assert(field.cars.every((c) => !c.withdrawn && c.loc.s < game.route.from));
    }
  } finally {
    sim.dispose();
  }
}
const solo = { car: 'ff_compact', time: 'midday' } as const;
if (process.argv[1]?.endsWith('/round.ts')) {
  if (!process.argv.includes('--up'))
    await runRound(
      { ...solo, uphill: false, drill: null },
      { rule: 'classic', leader: 1, opponent: null },
    );
  if (!process.argv.includes('--down'))
    await runRound(
      { ...solo, uphill: true, drill: 'complex' },
      { rule: 'breakaway', leader: 0, opponent: 'awd_rally' },
    );
}
