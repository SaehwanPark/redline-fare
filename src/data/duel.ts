import type { BattleSetup } from '../shared/circuit/battle';
import { models, type Model } from '../shared/circuit/grid';
import { legendPreset } from '../shared/circuit/legends';
import { courses } from '../shared/circuit/setup';
import { SeededRng } from '../shared/math';
import {
  VEHICLE_PRESETS,
  isVehicleId,
  type DrivingMode,
  type VehiclePreset,
} from '../shared/presets';
import { applyUpgradeLoadout } from '../shared/upgrades';
import { classPool } from './circuit-grid';

export function opponentModel(id: string, own: Model, setup: BattleSetup): Model {
  const choice = setup.opponent;
  if (setup.rival !== undefined || !choice || choice.kind === 'oneMake') return own;
  if (choice.kind === 'open') return choice.model;
  if (choice.kind === 'random') {
    const pool = models.filter((m) => m !== own);
    return pool[Math.floor(new SeededRng(choice.seed).next() * pool.length)]!;
  }
  const course = courses.find((c) => c.id === id);
  if (!course) throw RangeError('No class times for this track');
  return classPool(course.id, setup.level ?? 'Pro', own)[0] ?? own;
}

interface BattleCar {
  preset: VehiclePreset;
  mode: DrivingMode;
}

function stock(model: Model): BattleCar {
  return {
    preset: isVehicleId(model) ? VEHICLE_PRESETS[model] : legendPreset(model),
    mode: 'Sport',
  };
}

// Slot identity never follows the rolling start order. Resolve the draw and
// stock class rules once, before staging either car or allocating the judges.
export function battleCars(
  id: string,
  preset: VehiclePreset,
  mode: DrivingMode,
  setup: BattleSetup,
): [BattleCar, BattleCar] {
  const own = preset.track?.model ?? preset.id;
  const player: BattleCar = { preset, mode: preset.track ? 'Sport' : mode };
  const choice = setup.opponent;
  if (setup.rival !== undefined) {
    const fixed = stock(own);
    return [fixed, fixed];
  }
  if (!choice || choice.kind === 'oneMake') return [player, player];
  const model = opponentModel(id, own, setup);
  if (choice.kind === 'class') return [stock(own), stock(model)];
  if (choice.kind === 'open' && isVehicleId(model)) {
    const tuned = applyUpgradeLoadout(VEHICLE_PRESETS[model], choice.parts);
    return [player, { preset: tuned.preset, mode: choice.mode }];
  }
  return [player, stock(model)];
}
