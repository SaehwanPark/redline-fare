import type { VehicleId } from '../presets';
import { PHYSICS_VERSION } from './timing';
import { records } from './legends';
import type { Legend } from './legends';
import type { CourseId, Setup } from './setup';

// Version 3 remains the immutable road-car path. The record setups have
// their own physics and setup revisions, shared with the packaged replays.
export const LEGEND_PHYSICS_VERSION = 4;
export const LEGEND_SETUP_VERSION = 1;
export const ghostChoices = ['off', 'personal', 'ai'] as const;
export type GhostChoice = (typeof ghostChoices)[number];

export function referenceId(course: CourseId, version: number, car: Legend) {
  return [course, version, LEGEND_PHYSICS_VERSION, 'legends', car, LEGEND_SETUP_VERSION].join(':');
}
export function roadReferenceId(course: CourseId, version: number, car: VehicleId) {
  return [course, version, PHYSICS_VERSION, 'road', car, 'Comfort', 'stock', 1].join(':');
}
export function targetCar(s: Setup) {
  return s.group === 'legends' && s.id === 'north' && s.attack && s.practice === null
    ? s.legend
    : null;
}

export const medalSteps = [
  ['Platinum', 1],
  ['Gold', 5],
  ['Silver', 10],
  ['Bronze', 20],
] as const;
// The published times have three decimal places. Make the integer product
// first, then divide once. Never round the measured lap or the gap to a medal.
export function medal(car: Legend, seconds: number, valid: boolean) {
  if (!valid || !Number.isFinite(seconds) || seconds <= 0) return null;
  const target = records[car];
  if (seconds < target) return 'Legend';
  const ms = Math.round(target * 1000);
  for (const [name, percent] of medalSteps) {
    if (seconds <= (ms * (100 + percent)) / 100000) return name;
  }
  return null;
}

export function ghostChoice(s: Setup): GhostChoice {
  if (s.group === 'sports') return s.sportGhost;
  return s.group === 'legends' ? s.legendGhost : s.roadGhost;
}
export function nextGhost(s: Setup): Setup {
  if (s.group === 'sports')
    return { ...s, sportGhost: s.sportGhost === 'off' ? 'personal' : 'off' };
  const index = ghostChoices.indexOf(ghostChoice(s));
  const choice = ghostChoices[(index + 1) % ghostChoices.length]!;
  return s.group === 'road' ? { ...s, roadGhost: choice } : { ...s, legendGhost: choice };
}
