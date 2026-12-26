import { SeededRng } from '../math';
import { VEHICLE_PRESET_ORDER } from '../presets';
import { legends, sports, type CarId } from '../fleet';
import { standardLaps, lapLimit } from './race';
import type { Difficulty } from './difficulty';
import type { CourseId } from './setup';

export const gridSizes = [2, 4, 6, 8] as const;
export const formats = ['oneMake', 'class', 'open'] as const;
export const positions = ['front', 'middle', 'back', 'draw'] as const;
export const starts = ['standing', 'rolling'] as const;
// Keep the original thirteen entries in order for directional menu navigation.
export const models = [...VEHICLE_PRESET_ORDER, ...legends, ...sports] as const;
export type Model = CarId;
export interface RaceSetup {
  kind: 'race';
  laps: number;
  count: (typeof gridSizes)[number];
  level: Difficulty;
  format: (typeof formats)[number];
  start: (typeof starts)[number];
  position: (typeof positions)[number];
  seed: number;
  opponents: readonly Model[];
}
export function raceChoice(id: CourseId): RaceSetup {
  return {
    kind: 'race',
    laps: standardLaps[id],
    count: 4,
    level: 'Pro',
    format: 'oneMake',
    start: 'standing',
    position: 'back',
    seed: 71,
    opponents: ['gt3', 'fr_coupe', 'awd_rally', 'one', 'rr_classic', 'idr', 'ff_exec'],
  };
}

export function startPlace(r: RaceSetup) {
  switch (r.position) {
    case 'front':
      return 0;
    case 'middle':
      return Math.floor(r.count / 2);
    case 'back':
      return r.count - 1;
    case 'draw':
      return Math.floor(new SeededRng(r.seed).next() * r.count);
  }
}
export function sameClass(seconds: number, target: number) {
  return seconds >= target * 0.95 && seconds <= target * 1.05;
}
export function lapCap(model: Model) {
  // The energy-limited cars are tested individually. Do not infer a larger
  // limit from a short qualifying run or refill the battery on a new lap.
  return model === 'idr' || model === 'one' || model === 'evo' ? 5 : lapLimit;
}
export interface Entrant {
  model: Model;
  slot: number;
  place: number;
  median: number;
}

export function sharedLimit(drivers: readonly Entrant[]) {
  return drivers.reduce((n, d) => Math.min(n, lapCap(d.model)), lapLimit);
}
