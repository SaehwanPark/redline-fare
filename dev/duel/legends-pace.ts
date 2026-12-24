import assert from 'node:assert/strict';
import { HeadlessSimulation } from '../../src/core';
import { Battle, battleGrid } from '../../src/core/competition/battle';
import { battleRoutes } from '../../src/shared/circuit/battle';
import { legendPreset } from '../../src/shared/circuit/legends';
import { circuitLayout } from '../../src/shared/circuit/track';
import { DEFAULT_UPGRADE_LOADOUT } from '../../src/shared/upgrades';
import { readTrack } from '../legends/run';
import index from '../../src/data/generated/circuit-index.json';
for (const id of ['gp', 'north', 'south'] as const)
  for (const leader of [1, 0] as const) {
    const track = readTrack(id),
      section = battleRoutes(id, index[id])[0]!,
      preset = legendPreset('gt3');
    const sim = await HeadlessSimulation.create({
      layout: circuitLayout(track, battleGrid(track, section)),
      seed: 71,
      drivingMode: 'Sport',
    });
    try {
      sim.loadPreset(preset, true);
      const game = new Battle(
        sim,
        track,
        section,
        preset,
        'Sport',
        {
          leader,
          rule: 'classic',
          route: 0,
          level: 'Pro',
          opponent: { kind: 'open', model: 'idr', mode: 'Sport', parts: DEFAULT_UPGRADE_LOADOUT },
        },
        71,
      );
      const a = game.field.cars[0]!,
        b = game.field.cars[1]!;
      let hits = 0,
        off = 0;
      while (game.judge.decision === 'running' && game.ticks < 50000) {
        game.step(game.judge.started ? a.driver.drive(game.field.cars, 0) : a.driver.input);
        if (a.contact.began) hits++;
        if (!game.progress[1]!.inside) off++;
        if (game.ticks % 240 === 0 && game.ticks < 2401)
          console.log(
            id,
            leader,
            game.ticks / 120,
            ...[a.loc.s, b.loc.s, a.state.speedMs * 3.6, b.state.speedMs * 3.6].map(Math.round),
            b.driver.tactic,
          );
      }
      const gt3 = game.progress[0]!.finish / 120,
        idr = game.progress[1]!.finish / 120;
      console.log({ id, leader, gt3, idr, hits, off, decision: game.judge.decision });
      assert(game.progress.every((p) => !p.fault && p.finish > 0));
      assert.equal(hits, 0);
      assert.equal(off, 0);
      if (leader === 1) assert(idr < gt3 - 3);
      else assert(idr < gt3 + 1);
    } finally {
      sim.dispose();
    }
  }
