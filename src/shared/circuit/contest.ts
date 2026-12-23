import { defaultBattle, type BattleSetup } from './battle';
import { standardLaps } from './race';
import type { CourseId } from './setup';

export type Duel = BattleSetup & { kind: 'battle' };
export interface RaceSetup {
  kind: 'race';
  laps: number;
}
export type Contest = Duel | RaceSetup;
export const battleChoice: Duel = { ...defaultBattle, kind: 'battle' };
export function raceChoice(id: CourseId): RaceSetup {
  return { kind: 'race', laps: standardLaps[id] };
}
