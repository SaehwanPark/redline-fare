import { describe, expect, it } from 'vitest';
import { RaceBoard } from '../src/shared/circuit/race';
import {
  advanceCrown,
  calendar,
  finishHeat,
  isCrown,
  newCrown,
  nextHeat,
  standings,
  type Finish,
} from '../src/shared/circuit/championship';

function round(n: number, times: Finish[]) {
  return finishHeat(
    calendar[n]!,
    new RaceBoard(
      times.map((t) => ({
        gate: 1,
        distance: 100,
        completed: 1,
        finish: typeof t === 'number' ? t : -1,
        fault: typeof t === 'number' ? null : t,
      })),
      1,
    ),
  );
}

function season(...times: Finish[][]) {
  return times.reduce((s, t, i) => advanceCrown(s, round(i, t)), newCrown('idr', 26002));
}

describe('Triple Crown', () => {
  it('locks the field and accepts only the next round, once', () => {
    let s = newCrown('ff_compact', 26001);
    for (const [i, laps] of [3, 2, 1].entries()) {
      expect(nextHeat(s)).toMatchObject({
        id: calendar[i],
        contest: { count: 4, laps, seed: 26001, format: 'oneMake' },
      });
      const h = round(i, [10, 11, 12, 13]);
      s = advanceCrown(s, h);
      expect(advanceCrown(s, h)).toBe(s);
      expect(isCrown(JSON.parse(JSON.stringify(s)))).toBe(true);
    }
    expect(nextHeat(s)).toBeNull();
    expect(standings(s).map((r) => r.points)).toEqual([30, 18, 12, 6]);
    expect(advanceCrown(s, round(0, [3, 2, 4, 1]))).toBe(s);
  });
  it('shares occupied places and awards zero for retirement and disqualification', () => {
    const s = season([10, 10, 11, 'retire'], [10, 10, 10, 'recovery'], [20, 20, 20, 20]);
    const table = standings(s);
    expect(table.map((r) => r.rank)).toEqual([1, 1, 3, 4]);
    expect(table[0]!.scores).toEqual([8, 20 / 3, 5.5]);
    expect(table[0]!.points).toBe(242 / 12);
    expect(table[3]!.scores).toEqual([0, 0, 5.5]);
    expect(standings(season(['reverse', 'shortcut', 1, 2])).map((r) => r.points)).toEqual([
      10, 6, 0, 0,
    ]);
  });
  it('breaks ties first by wins, then by final place, preserving joint champions', () => {
    const wins = standings(season([10, 11, 12, 13], [13, 11, 10, 12]));
    expect(wins.find((r) => r.slot === 0)!.rank).toBeLessThan(wins.find((r) => r.slot === 1)!.rank);
    const last = standings(season([10, 11, 12, 13], [11, 10, 13, 12]));
    expect(last.map((r) => r.slot)).toEqual([1, 0, 3, 2]);
    const tied = standings(season([1, 1, 1, 3], [1, 1, 1, 3], [1, 1, 1, 3]));
    expect(tied.map((r) => r.points)).toEqual([20, 20, 20, 6]);
    expect(tied.map((r) => r.rank)).toEqual([1, 1, 1, 4]);
  });
  it('rejects incomplete and inconsistent results or a different course order', () => {
    const s = season([1, 2, 3, 4]);
    const h = s.heats[0]!;
    for (const wrong of [
      { id: 'north' },
      { ranks: [1, 1, 3, 4] },
      { times: [0, 2, 3, 4] },
      { times: [1, 2, 3] },
      { times: ['retire', 2, 3, 4] },
    ])
      expect(isCrown({ ...s, heats: [{ ...h, ...wrong }] })).toBe(false);
    expect(isCrown({ ...s, seed: -1 })).toBe(false);
    expect(isCrown({ ...s, model: 'other' })).toBe(false);
    const pending = { finish: -1, fault: null, completed: 0, distance: 1, gate: 0 };
    expect(() => finishHeat('gp', new RaceBoard(Array(4).fill(pending), 3))).toThrow();
  });
});
