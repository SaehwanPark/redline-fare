import type { Disqualification } from './battle';
import { models, raceChoice, type Model } from './grid';
import type { RaceBoard } from './race';
import type { CourseId } from './setup';

export const calendar = ['gp', 'south', 'north'] as const;
const awards = [10, 6, 4, 2] as const;
export type Finish = number | Disqualification;
export interface Heat {
  readonly id: CourseId;
  readonly ranks: readonly number[];
  readonly times: readonly Finish[];
}
export interface Crown {
  readonly model: Model;
  readonly seed: number;
  readonly heats: readonly Heat[];
}

export function newCrown(model: Model, seed = 71): Crown {
  return { model, seed, heats: [] };
}

export function nextHeat(series: Crown) {
  const id = calendar[series.heats.length];
  if (!id) return null;
  return { id, contest: { ...raceChoice(id), seed: series.seed } };
}

export function finishHeat(id: CourseId, board: Readonly<RaceBoard>): Heat {
  if (board.pending || board.cars.length !== awards.length) throw Error('Incomplete field');
  return {
    id,
    ranks: [...board.rank],
    times: board.cars.map((car) => car.fault ?? car.finish),
  };
}

function validHeat(value: unknown, index: number): value is Heat {
  if (
    !value ||
    typeof value !== 'object' ||
    !('id' in value) ||
    value.id !== calendar[index] ||
    !('times' in value) ||
    !('ranks' in value)
  )
    return false;
  const { times, ranks } = value;
  if (
    !Array.isArray(times) ||
    times.length !== awards.length ||
    !Array.isArray(ranks) ||
    ranks.length !== awards.length
  )
    return false;
  for (const [i, t] of times.entries()) {
    if (typeof t === 'number') {
      if (!Number.isFinite(t) || t <= 0) return false;
      const ahead = times.filter((other) => typeof other === 'number' && other < t).length;
      if (ranks[i] !== ahead + 1) return false;
    } else if (ranks[i] !== 0 || !['reverse', 'shortcut', 'recovery', 'retire'].includes(t))
      return false;
  }
  return true;
}

export function isCrown(value: unknown): value is Crown {
  if (
    !value ||
    typeof value !== 'object' ||
    !('model' in value) ||
    !('seed' in value) ||
    !('heats' in value)
  )
    return false;
  const { model, seed, heats } = value;
  return (
    models.some((m) => m === model) &&
    typeof seed === 'number' &&
    Number.isInteger(seed) &&
    seed >= 0 &&
    seed <= 0xffffffff &&
    Array.isArray(heats) &&
    heats.length <= calendar.length &&
    heats.every(validHeat)
  );
}

export function advanceCrown(series: Crown, heat: Heat): Crown {
  if (calendar[series.heats.length] !== heat.id) return series;
  if (!validHeat(heat, series.heats.length)) throw Error('Invalid results');
  return { ...series, heats: [...series.heats, heat] };
}

// Use twelfths so sharing any two, three or four places is exact even when
// two equal totals are reached by different sums of fractional awards.
function share(heat: Heat, slot: number) {
  const rank = heat.ranks[slot]!;
  if (!rank) return 0;
  const tied = heat.ranks.filter((r) => r === rank).length;
  let points = 0;
  for (let i = 0; i < tied; i++) points += awards[rank - 1 + i]!;
  return (12 * points) / tied;
}

export interface Standing {
  slot: number;
  rank: number;
  points: number;
  wins: number;
  last: number;
  scores: number[];
}

function compare(a: Standing, b: Standing) {
  return b.points - a.points || b.wins - a.wins || (a.last || 5) - (b.last || 5);
}

export function standings({ heats }: Crown): Standing[] {
  const table = awards
    .map((_, slot) => {
      const scores = heats.map((h) => share(h, slot));
      return {
        slot,
        rank: 1,
        points: scores.reduce((sum, score) => sum + score, 0) / 12,
        wins: heats.filter((h) => h.ranks[slot] === 1).length,
        last: heats.at(-1)?.ranks[slot] ?? 0,
        scores: scores.map((n) => n / 12),
      };
    })
    .sort(compare);
  for (let i = 1; i < table.length; i++) {
    const prev = table[i - 1]!,
      row = table[i]!;
    row.rank = compare(prev, row) ? i + 1 : prev.rank;
  }
  return table;
}
