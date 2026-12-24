import { mountainSimulation } from './mountain-simulation';
import { Battle, battleGrid } from './core/competition/battle';
import type { Track } from './shared/circuit/track';
import { mountainSection, type MountainDuel, type MountainSetup } from './shared/mountain';
import { mountainPreset } from './shared/mountain-cars';

// Battles never construct a solo clock or open the personal ghost store.
export async function mountainBattle(
  track: Track,
  setup: MountainSetup,
  duel: MountainDuel,
  seed: number,
) {
  const section = mountainSection(track, setup.drill);
  const sim = await mountainSimulation(track, battleGrid(track, section), setup.car, seed);
  try {
    const game = new Battle(
      sim,
      track,
      section,
      sim.getPreset(),
      'Sport',
      { rule: duel.rule, leader: duel.leader, level: 'Pro', route: 0 },
      seed,
      mountainPreset(duel.opponent ?? setup.car),
    );
    return { sim, game };
  } catch (e) {
    sim.dispose();
    throw e;
  }
}
