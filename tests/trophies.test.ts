import { TrophyStore, trophyPrefix } from '../src/trophy-store';
import { decodeBackup, encodeBackup } from '../src/shared/save-backup';
import { createInitialProgression } from '../src/shared/progression';
import { createHash } from 'node:crypto';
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

function storage() {
  const data = new Map<string, string>();
  let quota = Infinity;
  let dropped = false;
  const port = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem(key: string, value: string) {
      if (quota-- <= 0) throw Error('Quota');
      if (!dropped) data.set(key, value);
    },
  };
  const tab = () =>
    new TrophyStore(
      () => port,
      async (work) => work(),
    );
  return {
    data,
    tab,
    limit(n: number) {
      quota = n;
    },
    drop(value: boolean) {
      dropped = value;
    },
  };
}

it('serializes results from two tabs, handles a failed read-back, and retries the same finish', async () => {
  const local = storage(),
    a = local.tab(),
    b = local.tab();
  const initial = trophy(place, [first]);
  expect(await a.save(initial)).toBe('first');
  expect(await b.save(initial)).toBe('duplicate');
  local.drop(true);
  const notices: string[] = [];
  expect(await b.save(trophy(place, [slow]), (r) => notices.push(r))).toBe('failed');
  expect(b.backup().items[0]?.count).toBe(2);
  expect(b.read().items[0]?.count).toBe(1);
  local.drop(false);
  expect(await a.save(trophy(place, [fast]))).toBe('repeat');
  expect(await b.retry()).toBe(true);
  expect(await b.retry()).toBe(true);
  expect(notices).toEqual(['failed', 'repeat']);
  expect(local.tab().read().items).toEqual([trophy(place, [first, fast, slow])]);
});

it('resumes an interrupted merge and keeps corrupted slots untouched when a backup is available', async () => {
  const local = storage(),
    tab = local.tab();
  const items = trophyRoutes.flatMap((route) =>
    fleet.map((car) => trophy({ route, car }, [first, slow])),
  );
  local.limit(12);
  expect(await tab.merge(items)).toBe(false);
  expect(tab.read().items).toHaveLength(12);
  local.limit(Infinity);
  expect(await tab.merge(items)).toBe(true);
  expect(await tab.merge(items)).toBe(true);
  const key = trophyPrefix + 'gp:ff_compact';
  const damaged = local.data.get(key)!.replace(slow[0], '9'.repeat(32));
  local.data.set(key, damaged);
  expect(tab.read().damaged).toBe(1);
  expect(tab.read().items).toHaveLength(89);
  expect(await tab.merge(items)).toBe(true);
  expect(local.data.get(key)).toBe(damaged);
  expect(local.tab().read().items).toEqual(items);
  local.data.delete(key);
  expect(local.tab().read().items).toEqual(items);
  local.data.set(key, '{');
  local.data.set(key + ':repair', '{');
  expect(await tab.merge(items)).toBe(false);
  expect(tab.read().items).toHaveLength(89);
  expect(local.data.get(key)).toBe('{');
  expect(local.data.get(key + ':repair')).toBe('{');
});

it('validates v3 trophy histories and accepts the original checksummed v2 without awarding anything', async () => {
  const progress = createInitialProgression(),
    items = [trophy(place, [first, fast, slow])];
  const backup = await encodeBackup(progress, items);
  expect(await decodeBackup(backup)).toEqual({
    ok: true,
    progress,
    trophies: items,
    legacy: false,
  });
  expect(await decodeBackup(backup.replace(slow[0], '9'.repeat(32)))).toEqual({
    ok: false,
    reason: 'checksum',
  });
  const sha256 = createHash('sha256').update(JSON.stringify(progress)).digest('hex');
  const old = JSON.stringify({ format: 'redline-fare', version: 2, progress, sha256 });
  expect(await decodeBackup(old)).toEqual({ ok: true, progress, legacy: false });
});

it('preserves a tied first timestamp and can export failures even when site storage cannot be read', async () => {
  const earlierId: Finish = ['0'.repeat(32), first[1], 94];
  expect(trophy(place, [first, earlierId])).toMatchObject({
    firstSeconds: first[2],
    count: 2,
    bestSeconds: 94,
  });
  const tab = new TrophyStore(
    () => {
      throw Error('Disabled');
    },
    async (work) => work(),
  );
  expect(await tab.save(trophy(place, [first]))).toBe('failed');
  const { items, unavailable } = tab.backup();
  expect(unavailable).toBe(true);
  expect(items).toEqual([trophy(place, [first])]);
  expect(await tab.retry()).toBe(false);
  expect(tab.unsaved).toBe(1);
});
