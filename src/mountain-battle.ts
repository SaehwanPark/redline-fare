import { HeadlessSimulation } from './core';
import { Battle, battleGrid } from './core/competition/battle';
import { circuitLayout, type Track } from './shared/circuit/track';
import { mountainSection, type MountainDuel, type MountainSetup } from './shared/mountain';
import { VEHICLE_PRESETS } from './shared/presets';

// Battles never construct a solo clock or open the personal ghost store.
export async function mountainBattle(
  track: Track,
  setup: MountainSetup,
  duel: MountainDuel,
  seed: number,
) {
  const section = mountainSection(track, setup.drill);
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, battleGrid(track, section)),
    presetId: setup.car,
    drivingMode: 'Sport',
    seed,
  });
  try {
    const game = new Battle(
      sim,
      track,
      section,
      sim.getPreset(),
      'Sport',
      { rule: duel.rule, leader: duel.leader, level: 'Pro', route: 0 },
      seed,
      VEHICLE_PRESETS[duel.opponent ?? setup.car],
    );
    return { sim, game };
  } catch (e) {
    sim.dispose();
    throw e;
  }
}
