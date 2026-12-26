import { competitionCar } from '../shared/circuit/setup';
import classes from './generated/circuit-classes.json';
import type { Difficulty } from '../shared/circuit/difficulty';
import type { CourseId, Setup } from '../shared/circuit/setup';
import {
  models,
  startPlace,
  sameClass,
  type Entrant,
  type Model,
  type RaceSetup,
} from '../shared/circuit/grid';

export function classPool(id: CourseId, level: Difficulty, target: Model) {
  const table = classes[id][level];
  const time = table[target];
  return models
    .filter((m) => m !== target && sameClass(table[m], time))
    .sort((a, b) => Math.abs(table[a] - time) - Math.abs(table[b] - time));
}

// Slot zero is always the player. Place is the physical position on the grid.
export function lineUp(s: Setup, r: RaceSetup) {
  const target: Model = competitionCar(s);
  const table = classes[s.id][r.level];
  const pool = classPool(s.id, r.level, target);
  const place = startPlace(r);
  const drivers: Entrant[] = [];
  for (let slot = 0; slot < r.count; slot++) {
    let model = target;
    if (slot > 0) {
      if (r.format === 'open') model = r.opponents[slot - 1] ?? target;
      if (r.format === 'class' && pool.length) model = pool[(slot - 1) % pool.length]!;
    }
    drivers.push({
      model,
      slot,
      place: slot === 0 ? place : slot <= place ? slot - 1 : slot,
      median: table[model],
    });
  }
  return drivers;
}
