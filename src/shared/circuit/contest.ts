import { defaultBattle, type BattleSetup } from './battle';

export type Contest = BattleSetup & { kind: 'battle' };
export const battleChoice: Contest = { ...defaultBattle, kind: 'battle' };
