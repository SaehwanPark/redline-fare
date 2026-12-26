import { HeadlessSimulation } from '../../src/core/simulation';
import { Battle, battleGrid } from '../../src/core/competition/battle';
import { mountainBattle } from '../../src/mountain-battle';
import { eventSetup } from '../../src/shared/circuit/events';
import { circuitPreset, courses } from '../../src/shared/circuit/setup';
import { DEFAULT_UPGRADE_LOADOUT } from '../../src/shared/upgrades';
import { circuitLayout, type Track } from '../../src/shared/circuit/track';
import type { CarId } from '../../src/shared/fleet';
export async function prepareBattle(
  track: Track,
  seed: number,
  car: CarId,
  other: CarId,
  leader: 0 | 1,
) {
  const course = courses.find((c) => c.id === track.id);
  const route = { name: 'Full', from: 0, to: track.length };
  if (!course) {
    const duel = { rule: 'classic', leader, opponent: other === car ? null : other } as const;
    return mountainBattle(
      track,
      { uphill: track.direction === 'reverse', time: 'midday', drill: null, car, duel },
      duel,
      seed,
    );
  }
  const spec = circuitPreset(eventSetup(course.id, car));
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, battleGrid(track, route)),
    presetId: spec.id,
    seed,
    drivingMode: 'Sport',
  });
  sim.loadPreset(spec, true);
  const game = new Battle(
    sim,
    track,
    route,
    spec,
    'Sport',
    {
      rule: 'classic',
      route: 3,
      level: 'Pro',
      leader,
      opponent:
        car === other
          ? { kind: 'oneMake' }
          : { kind: 'open', mode: 'Sport', model: other, parts: DEFAULT_UPGRADE_LOADOUT },
    },
    seed,
  );
  return { sim, game };
}
