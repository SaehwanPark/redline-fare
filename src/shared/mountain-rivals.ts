import type { BattleJudge } from './circuit/battle';
import type { MountainCar } from './mountain-cars';
import type { MountainDuel, MountainSetup } from './mountain';

export interface RivalLeg extends MountainSetup {
  index: number;
  duel: MountainDuel;
}
export type RivalResult = Pick<BattleJudge, 'decision' | 'winner'>;

// Each leg consumes one Breakaway verdict. A replay gets a fresh leg object
// so neither a double submission nor a delayed callback can change the score.
export class RivalSeries {
  private active: RivalLeg | null = null;
  private readonly history: RivalResult[] = [];
  private readonly points = [0, 0] as [number, number];
  constructor(
    readonly car: MountainCar,
    readonly opponent: MountainCar,
    readonly time: MountainSetup['time'],
  ) {}

  get results(): readonly RivalResult[] {
    return this.history;
  }
  get score(): readonly [number, number] {
    return this.points;
  }
  get result(): 'win' | 'loss' | 'draw' | null {
    const last = this.history.at(-1);
    if (last?.decision === 'retire') return last.winner === 0 ? 'win' : 'loss';
    if (this.history.length !== 4) return null;
    const [a, b] = this.points;
    return a > b ? 'win' : a < b ? 'loss' : 'draw';
  }

  begin(): RivalLeg {
    if (this.result) throw Error('Series already complete');
    const index = this.history.length;
    return (this.active = {
      index,
      car: this.car,
      uphill: index >= 2,
      drill: null,
      time: this.time,
      duel: { leader: index % 2 === 0 ? 1 : 0, rule: 'breakaway', opponent: this.opponent },
    });
  }

  settle(leg: RivalLeg, { decision, winner }: RivalResult) {
    if (leg !== this.active || leg.index !== this.history.length || this.result) return false;
    if (decision === 'both' || decision === 'swap') {
      if (winner !== -1) return false;
    } else {
      if (winner !== 0 && winner !== 1) return false;
      switch (decision) {
        case 'pass':
          if (winner === leg.duel.leader) return false;
          break;
        case 'breakaway':
          if (winner !== leg.duel.leader) return false;
          break;
        case 'recovery':
        case 'reverse':
        case 'shortcut':
        case 'retire':
          break;
        default:
          return false;
      }
      if (decision !== 'retire') this.points[winner]++;
    }
    this.active = null;
    if (decision !== 'both') this.history.push({ decision, winner });
    return true;
  }
}
