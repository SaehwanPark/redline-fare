import { parseSetup, type Setup } from './circuit/setup';
import { carGroup, isLegend, isSport } from './fleet';
import type { MountainSetup } from './mountain';
import { trophyMode, type TrophyPlace } from './trophies';

// Apply the shortcut to the temporary solo setup. Browsing and backing out
// must not select a different car for the next visit to the regular menu.
export function trophyCircuit(previous: Setup, place: TrophyPlace): Setup {
  if (trophyMode(place) !== 'circuit') throw Error('Not a circuit');
  const { car, route } = place;
  const choice = isSport(car) ? { sport: car } : isLegend(car) ? { legend: car } : { car };
  return parseSetup({
    ...previous,
    ...choice,
    group: carGroup(car),
    filter: 'all',
    id: route,
    practice: null,
    attack: true,
    live: false,
  });
}
export function trophyMountain(previous: MountainSetup, place: TrophyPlace): MountainSetup {
  if (trophyMode(place) !== 'mountain') throw Error('Not a mountain route');
  return { ...previous, car: place.car, uphill: place.route === 'up', drill: null, duel: null };
}
