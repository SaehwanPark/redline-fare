import { lineUp } from '../../data/circuit-grid';
import type { Track } from '../../shared/circuit/track';
import { circuitPreset, type Setup } from '../../shared/circuit/setup';
import { legendPreset } from '../../shared/circuit/legends';
import { styles } from '../../shared/circuit/difficulty';
import { sharedLimit, gridSizes, type RaceSetup, type Model } from '../../shared/circuit/grid';
import { isVehicleId, VEHICLE_PRESETS } from '../../shared/presets';
import { validLaps } from '../../shared/circuit/race';
import { stationBefore, type Entry } from './field';

function stock(model: Model) {
  return isVehicleId(model) ? VEHICLE_PRESETS[model] : legendPreset(model);
}

export function raceGrid(track: Track, s: Setup, r: RaceSetup): Entry[] {
  const drivers = lineUp(s, r);
  if (!gridSizes.includes(r.count) || !validLaps(r.laps, sharedLimit(drivers)))
    throw RangeError('Invalid grid size or lap count');
  const player = circuitPreset(s);
  const rolling = r.start === 'rolling';
  return drivers.map(({ model, place, slot }) => {
    const own = r.format === 'oneMake' || (r.format === 'open' && slot === 0);
    return {
      preset: own ? player : stock(model),
      mode: own && s.group === 'road' ? s.mode : 'Sport',
      style: styles[r.level],
      start: stationBefore(track, (rolling ? 58 : 22) + 13 * place),
      lateral: place % 2 ? -1.35 : 1.35,
      speed: rolling ? 12 : 0,
    };
  });
}
