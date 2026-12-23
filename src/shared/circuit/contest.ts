import { defaultBattle, type BattleSetup } from './battle';
import type { RaceSetup } from './grid';
export { raceChoice, type RaceSetup } from './grid';

export type Duel = BattleSetup & { kind: 'battle' };
export type Contest = Duel | RaceSetup;
export const battleChoice: Duel = { ...defaultBattle, kind: 'battle' };
