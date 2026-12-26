import { expect, it } from 'vitest';
import { fleet } from '../src/shared/fleet';
import {
  readCollection,
  readTrophy,
  trophy,
  trophyRoutes,
  type Finish,
} from '../src/shared/trophies';

const place = { route: 'gp', car: 'ff_compact' } as const;
const first: Finish = ['1'.repeat(32), 1700000000000, 125.3];
const fast: Finish = ['2'.repeat(32), 1700000000001, 118];
const slow: Finish = ['3'.repeat(32), 1700000000002, 135];

it('keeps 90 independent slots with stable first times when two histories overlap', () => {
  const items = trophyRoutes.flatMap((route) =>
    fleet.map((car) => trophy({ route, car }, [first, fast, first, slow])),
  );
  expect(readCollection(JSON.parse(JSON.stringify(items)))).toEqual(items);
  expect(items).toHaveLength(90);
  expect(readCollection([...items, items[0]])).toBeNull();
  for (const t of items) {
    expect(t).toMatchObject({
      count: 3,
      firstAt: first[1],
      firstSeconds: first[2],
      bestSeconds: fast[2],
    });
    expect(trophy(t, [slow, fast, ...t.finishes])).toEqual(t);
  }
});

it('rejects inconsistent totals, conflicting finish IDs, invalid routes and non-finite times', () => {
  const item = trophy(place, [first]);
  for (const change of [
    { car: 'toString' },
    { route: 'gp:0' },
    { count: 90 },
    { firstAt: 0 },
    { bestSeconds: 9 },
    { firstSeconds: 4 },
    { finishes: [first, first] },
    { finishes: [] },
  ]) {
    expect(readTrophy({ ...item, ...change })).toBeNull();
  }
  expect(() => trophy(place, [first, [first[0], first[1], 50]])).toThrow();
  for (const t of [NaN, Infinity, 0, -1])
    expect(() => trophy(place, [[first[0], first[1], t]])).toThrow();
});
