import type { BattleJudge, Decision } from './battle';
import type { Duel } from './contest';
import type { DriverStyle } from './difficulty';
import type { Model } from './grid';
import type { CourseId } from './setup';

export interface Rival {
  readonly name: string;
  readonly id: CourseId;
  readonly route: number;
  readonly model: Model;
  readonly style: DriverStyle;
}

// Both entrants drive the same stock car. Only the AI's input policy changes.
export const rivals: readonly Rival[] = [
  {
    name: 'Mara',
    id: 'gp',
    route: 0,
    model: 'ff_compact',
    style: {
      specialty: 'brake',
      corner: 4.6,
      deceleration: 5.6,
      throttle: 0.92,
      lineError: 0.09,
      closingSpeed: 2,
    },
  },
  {
    name: 'Sol',
    id: 'south',
    route: 1,
    model: 'fr_coupe',
    style: {
      specialty: 'corner',
      corner: 5.85,
      deceleration: 4.2,
      throttle: 0.95,
      lineError: 0.04,
      closingSpeed: 2.3,
    },
  },
  {
    name: 'June',
    id: 'gp',
    route: 2,
    model: 'rr_classic',
    style: {
      specialty: 'defend',
      corner: 4.85,
      deceleration: 4.6,
      throttle: 0.94,
      lineError: 0.06,
      closingSpeed: 1.8,
    },
  },
  {
    name: 'Ivo',
    id: 'north',
    route: 2,
    model: 'gt2',
    style: {
      specialty: 'speed',
      corner: 4.95,
      deceleration: 4.55,
      throttle: 1,
      lineError: 0.06,
      closingSpeed: 1.5,
    },
  },
  {
    name: 'Noa',
    id: 'south',
    route: 0,
    model: 'gt3',
    style: {
      specialty: 'steady',
      corner: 5.3,
      deceleration: 4.65,
      throttle: 0.93,
      lineError: 0,
      closingSpeed: 2.2,
    },
  },
];

export function rivalDuel(index: number, leader: 0 | 1): Duel {
  const rival = rivals[index];
  if (!rival) throw RangeError('Unknown rival');
  return { kind: 'battle', leader, rule: 'breakaway', route: rival.route, rival: index };
}

type Verdict = Exclude<Decision, 'running' | 'swap' | 'both'>;
export interface Challenge {
  readonly rival: number;
  readonly leader: 0 | 1;
  readonly winner: 0 | 1;
  readonly reason: Verdict;
  readonly round: number;
}

export function challengeResult(judge: Readonly<BattleJudge>): Challenge {
  const { winner, decision, setup, round } = judge;
  if (
    setup.rival === undefined ||
    (winner !== 0 && winner !== 1) ||
    decision === 'running' ||
    decision === 'swap' ||
    decision === 'both'
  )
    throw Error('Incomplete challenge');
  return { rival: setup.rival, leader: setup.leader, winner, reason: decision, round };
}

// Prefix length of first victories. Rematches can update the last result,
// but never take back a victory or skip an opponent.
export interface Rivals {
  readonly cleared: number;
  readonly last: readonly Challenge[];
}
export function isChallenge(x: unknown): x is Challenge {
  if (
    !x ||
    typeof x !== 'object' ||
    !('rival' in x) ||
    !('leader' in x) ||
    !('winner' in x) ||
    !('reason' in x) ||
    !('round' in x)
  )
    return false;
  const { rival, leader, winner, reason, round } = x;
  if (
    typeof rival !== 'number' ||
    !rivals[rival] ||
    (leader !== 0 && leader !== 1) ||
    (winner !== 0 && winner !== 1) ||
    typeof round !== 'number' ||
    !Number.isSafeInteger(round) ||
    round < 1
  )
    return false;
  const front = round % 2 ? leader : 1 - leader;
  if (reason === 'pass') return winner !== front;
  if (reason === 'breakaway') return winner === front;
  return (
    reason === 'retire' || reason === 'recovery' || reason === 'shortcut' || reason === 'reverse'
  );
}
export function isRivals(value: unknown): value is Rivals {
  if (!value || typeof value !== 'object' || !('cleared' in value) || !('last' in value))
    return false;
  const { cleared, last } = value;
  return (
    typeof cleared === 'number' &&
    Number.isInteger(cleared) &&
    cleared >= 0 &&
    cleared <= rivals.length &&
    Array.isArray(last) &&
    last.length >= cleared &&
    last.length <= cleared + 1 &&
    last.every((r, i) => isChallenge(r) && r.rival === i && (r.winner === 1 || i < cleared))
  );
}
export function recordChallenge(progress: Rivals, result: Challenge): Rivals {
  if (!isChallenge(result) || result.rival > progress.cleared) return progress;
  const last = progress.last.slice();
  last[result.rival] = result;
  const unlock = result.winner === 0 && result.rival === progress.cleared;
  return { last, cleared: progress.cleared + Number(unlock) };
}
