import { defaultBattle, type BattleSetup } from '../../src/shared/circuit/battle';
import { parseSetup } from '../../src/shared/circuit/setup';
import { DEFAULT_UPGRADE_LOADOUT } from '../../src/shared/upgrades';
import { battleTape } from './pad';

// Real, reproducible controls for the two rounds in the candidate check.
// Use the original demonstration's Expert pace on the recording car.
export function northTape() {
  const setup = parseSetup({ id: 'north', group: 'legends', legend: 'evo', time: 'late_night' });
  const contest: BattleSetup = {
    ...defaultBattle,
    opponent: { kind: 'open', model: 'idr', mode: 'Sport', parts: DEFAULT_UPGRADE_LOADOUT },
  };
  return battleTape(setup, contest, 'Expert', 1);
}
export function gpTape() {
  const setup = parseSetup({ id: 'gp', group: 'legends', legend: 'idr' });
  return battleTape(setup, { ...defaultBattle, route: 1, rule: 'breakaway' }, 'Pro', 1);
}
