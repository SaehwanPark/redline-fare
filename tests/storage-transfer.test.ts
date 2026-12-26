import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { firstId, previousId, productId, storageKeys } from '../src/shared/storage-keys';
import { findStored } from '../src/migrate-storage';
import { SAVE_KEY, PREVIOUS_SAVE_KEY, ProgressionStore } from '../src/progression-store';
import { SETTINGS_KEY, SettingsStore } from '../src/settings-store';
import { VIEW_KEY, ViewStore } from '../src/view-store';
import { COURSE_MAP_KEY, CourseMapStore } from '../src/course-map-store';
import { MOUNTAIN_SELECTION_KEY, MountainSelection } from '../src/mountain-selection';
import { CompetitionBook, competitionKeys } from '../src/competition-store';
import { TrophyStore, trophyPrefix } from '../src/trophy-store';
import { decodeBackup, encodeBackup } from '../src/shared/save-backup';
import { readLap, readEntry, readSetup, storedLap } from '../src/circuit-store';
import { parseSetup, recordKey } from '../src/shared/circuit/setup';
import { DEFAULT_SETTINGS } from '../src/shared/driver-settings';
import { mountainKey } from '../src/shared/mountain';
import { TimedTrip } from '../src/mountain-trip';
import { slope } from '../dev/mountain/slope';

const fixtures: {
  format: string;
  version: number;
  backup: string;
  storage: Record<string, string>;
}[] = JSON.parse(gunzipSync(readFileSync('docs/data/drive/61a/saves.json.gz')).toString());
const old = fixtures[2]!.storage;
function from(key: string, id = previousId as string) {
  return id + key.slice(key.indexOf(':'));
}
function device(data: Record<string, string> = {}) {
  const slots = new Map(Object.entries(data));
  let writes = 0;
  const port = {
    limit: Infinity,
    drop: false,
    getItem: (key: string) => slots.get(key) ?? null,
    setItem(key: string, value: string) {
      if (writes++ >= this.limit) throw Error('Quota');
      if (!this.drop) slots.set(key, value);
    },
    removeItem: (key: string) => slots.delete(key),
  };
  const open = () => port;
  return { slots, port, open, read: (key: string) => slots.get(key), writes: () => writes };
}
afterEach(() => vi.unstubAllGlobals());

it.each(fixtures)(
  'migrates the original storage and backup version $version twice without deleting anything',
  async (sample) => {
    const disk = device(sample.storage);
    const prior = await decodeBackup(sample.backup);
    if (!prior.ok) throw Error(prior.reason);
    const progress = new ProgressionStore(disk.open);
    const state = progress.load();
    expect(state).toEqual(prior.progress);
    expect(state).toMatchObject({
      license: 'issued',
      wallet: 10,
      activeVehicleId: 'rr_classic',
      upgradesByVehicle: { ff_compact: { turbo: 1 } },
    });
    expect(disk.read(SAVE_KEY)).toBe(sample.storage[from(SAVE_KEY, sample.format)]);
    expect(new SettingsStore(disk.open).current.muted).toBe(true);
    const first = disk.writes();
    expect(progress.load()).toEqual(state);
    expect(disk.writes()).toBe(first);
    progress.save({ ...state, wallet: 23 });
    expect(progress.load().wallet).toBe(23);
    for (const [key, v] of Object.entries(sample.storage)) expect(disk.read(key)).toBe(v);
  },
);

it('writes separate compatible copies for both rollback builds', async () => {
  const b = await decodeBackup(fixtures[2]!.backup);
  if (!b.ok) throw Error(b.reason);
  const latest = await encodeBackup(b.progress, b.trophies);
  expect(JSON.parse(latest).format).toBe(productId);
  expect(await decodeBackup(latest)).toEqual(b);
  expect(await encodeBackup(b.progress, b.trophies, '1.82')).toBe(fixtures[2]!.backup);
  expect(JSON.parse(await encodeBackup(b.progress, b.trophies, '1.67'))).toEqual(
    JSON.parse(fixtures[1]!.backup),
  );
});

it.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])(
  'retries a partial transfer stopped after %i writes',
  async (limit) => {
    const disk = device(old);
    disk.port.limit = limit;
    const load = () => {
      const progress = new ProgressionStore(disk.open);
      expect(progress.load().completedCalls).toBe(1);
      expect(progress.previous()?.wallet).toBe(2000);
      expect(new SettingsStore(disk.open).current.muted).toBe(true);
      expect(new ViewStore(disk.open).current).toMatchObject({ mode: 'cockpit', fov: 65 });
      expect(new CourseMapStore(disk.open).enabled).toBe(false);
      expect(new MountainSelection(disk.open)).toMatchObject({ car: 'nsx', opponent: 'r32' });
      expect(new CompetitionBook(disk.open).results.rivals.cleared).toBe(1);
      const trophies = new TrophyStore(disk.open, async (task) => task());
      expect(trophies.read().items.map((t) => t.count)).toEqual([1, 1, 1]);
      return trophies;
    };
    load();
    disk.port.limit = Infinity;
    const t = load();
    const written = disk.writes();
    expect(await t.merge(t.read().items)).toBe(true);
    load();
    expect(disk.writes()).toBe(written);
    for (const [k, v] of Object.entries(old)) expect(disk.read(k)).toBe(v);
    for (const k of [
      SAVE_KEY,
      PREVIOUS_SAVE_KEY,
      SETTINGS_KEY,
      VIEW_KEY,
      COURSE_MAP_KEY,
      MOUNTAIN_SELECTION_KEY,
      ...competitionKeys,
      trophyPrefix + 'gp:ff_compact',
    ])
      expect(disk.read(k)).toBe(old[from(k)]);
  },
);

it('distinguishes current, second and first generation, including a damaged repair slot', () => {
  const prior = old[from(SAVE_KEY)]!;
  const disk = device({ ...fixtures[0]!.storage, ...old, [SAVE_KEY]: '{broken' });
  const progress = new ProgressionStore(disk.open);
  const second = JSON.stringify({ ...JSON.parse(prior), wallet: 117 });
  disk.slots.set(from(SAVE_KEY), second);
  expect(progress.load().wallet).toBe(117);
  const repair = SAVE_KEY + ':repair';
  expect(disk.read(repair)).toBe(second);
  expect(disk.read(SAVE_KEY)).toBe('{broken');
  disk.slots.set(repair, 'bad');
  disk.slots.set(from(SAVE_KEY), 'bad-second');
  expect(progress.load().wallet).toBe(10);
  expect(progress.saveIssue).toBe('unavailable');
  progress.save({ ...progress.load(), wallet: 220 });
  expect(disk.read(repair)).toBe('bad');
  expect(disk.read(SAVE_KEY)).toBe('{broken');
  disk.slots.set(SAVE_KEY, JSON.stringify({ ...JSON.parse(prior), wallet: 234 }));
  expect(progress.load().wallet).toBe(234);
});

it('does not accept an unconfirmed write or replace another tab after a probe', () => {
  const disk = device(old);
  disk.port.drop = true;
  const store = new ProgressionStore(disk.open);
  expect(store.load().wallet).toBe(10);
  expect(store.saveIssue).toBe('unavailable');
  disk.port.drop = false;
  expect(store.load().wallet).toBe(10);
  expect(store.saveIssue).toBeNull();
  const key = COURSE_MAP_KEY;
  disk.slots.delete(key);
  const original = disk.port.getItem;
  let n = 0;
  disk.port.getItem = (k) => {
    if (k === key && ++n === 2) disk.slots.set(k, 'true');
    return original(k);
  };
  expect(findStored(disk.port, key, (s) => s === 'true' || s === 'false').raw).toBe('true');
  expect(disk.read(key)).toBe('true');
  expect(disk.read(from(key))).toBe('false');
});

it('falls back from well-formed but unusable preferences without changing the damaged originals', () => {
  const disk = device({
    ...old,
    [SETTINGS_KEY]: '{"muted":"no"}',
    [VIEW_KEY]: '{"mode":"none"}',
    [COURSE_MAP_KEY]: '0',
    [MOUNTAIN_SELECTION_KEY]: '{}',
  });
  expect(new SettingsStore(disk.open).current.muted).toBe(true);
  expect(new ViewStore(disk.open).current.mode).toBe('cockpit');
  expect(new CourseMapStore(disk.open).enabled).toBe(false);
  expect(new MountainSelection(disk.open).car).toBe('nsx');
  for (const k of [SETTINGS_KEY, VIEW_KEY, COURSE_MAP_KEY, MOUNTAIN_SELECTION_KEY]) {
    expect(disk.read(k + ':repair')).toBe(old[from(k)]);
    expect(disk.read(k)).not.toBe(old[from(k)]);
  }
});

it('uses the latest valid competition sequence across all slots and rejects a stale writer', () => {
  const [a, b] = competitionKeys;
  const start = old[from(a)]!;
  const newest = old[from(b)]!;
  const disk = device({
    [a]: start,
    [b]: '{',
    [from(a)]: newest,
    [from(b, firstId)]: newest.replace('26003', '26009'),
  });
  const book = new CompetitionBook(disk.open);
  expect(book.results.rivals.cleared).toBe(1);
  expect(disk.read(a)).toBe(start);
  expect(disk.read(b)).toBe('{');
  expect(disk.read(b + ':repair')).toBe(newest);
  disk.slots.set(from(a), start);
  book.resetCrown();
  expect(book.notice).toBe('conflict');
  expect(disk.read(b + ':repair')).toBe(newest);
  expect(new CompetitionBook(disk.open).results.crown).not.toBeNull();
});

it('migrates setup, entries and both timed legs with the same inner identity', () => {
  const setup = parseSetup({ group: 'sports', sport: 'r32', id: 'north' });
  const battle = productId + ':circuit:battle:v1';
  const track = slope();
  const trip = mountainKey(track, 'gc8', DEFAULT_SETTINGS) + ':round-trip:v1';
  const data = JSON.stringify({ key: from(trip), down: 50000, up: 61000, total: 111000 });
  const disk = device({
    [from(trip)]: data,
    [from(battle)]: JSON.stringify({ car: 'r32', setup, field: { kind: 'class' } }),
    [productId + ':circuit:v1']: JSON.stringify({ id: 'north', car: 'damaged' }),
    [previousId + ':circuit:v1']: JSON.stringify(setup),
  });
  vi.stubGlobal('localStorage', disk.port);
  expect(readSetup()).toEqual(setup);
  expect(disk.read(productId + ':circuit:v1:repair')).toBe(JSON.stringify(setup));
  expect(readEntry('battle')?.contest).toMatchObject({ opponent: { kind: 'class' } });
  expect(new TimedTrip(track, 'gc8', DEFAULT_SETTINGS).best).toBe(111000);
  expect(disk.read(trip)).toBe(data);
  const lap = { time: 3, trace: [0, 1, 2, 3], splits: [1, 1, 1] };
  const key = recordKey(setup, 1, DEFAULT_SETTINGS);
  const raw = JSON.stringify(storedLap(from(key), lap));
  disk.slots.set(from(key), raw);
  expect(readLap(key, 30)).toEqual(lap);
  expect(disk.read(key)).toBe(raw);
  for (const other of [
    key.replace(':1:5:', ':1:4:'),
    key.replace('r32:1:', 'r32:2:'),
    key.replace('north', 'gp'),
  ]) {
    expect(other).not.toBe(key);
    disk.slots.set(storageKeys(other)[1]!, raw);
    expect(readLap(other, 30)).toBeNull();
    expect(disk.read(other)).toBeUndefined();
  }
});
