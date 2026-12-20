import { describe, expect, it } from 'vitest';
import { ProgressionStore, SAVE_KEY } from '../src/progression-store';
import { createInitialProgression } from '../src/shared/progression';

function storageFixture() {
  const data = new Map<string, string>();
  let denied = false;
  let full = false;
  function storage() {
    if (denied) throw new Error('access denied');
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem(key: string, value: string) {
        if (full) throw new Error('storage full');
        data.set(key, value);
      },
    };
  }
  return {
    data,
    open: () => new ProgressionStore(storage),
    deny: (value: boolean) => (denied = value),
    fill: (value: boolean) => (full = value),
  };
}

describe('Philadelphia browser saves', () => {
  const earned = createInitialProgression('ff_compact', 86);

  it('preserves another tab’s fare even before the storage event arrives', () => {
    const disk = storageFixture();
    const first = disk.open();
    const older = disk.open();
    const stale = older.load();
    first.load();
    first.save(earned);
    older.save(stale);
    expect(older.saveIssue).toBe('changed');
    expect(older.load()).toEqual(earned);
    expect(older.saveIssue).toBeNull();
  });

  it('notifies a stale tab of a deletion and keeps the save deleted', () => {
    const disk = storageFixture();
    disk.data.set(SAVE_KEY, JSON.stringify(earned));
    const store = disk.open();
    store.load();
    disk.data.delete(SAVE_KEY);
    store.checkForChange();
    expect(store.saveIssue).toBe('changed');
    store.save(earned);
    expect(disk.data.has(SAVE_KEY)).toBe(false);
  });

  it('does not replace a save that was inaccessible at startup', () => {
    const disk = storageFixture();
    disk.data.set(SAVE_KEY, JSON.stringify(earned));
    disk.deny(true);
    const store = disk.open();
    const temporary = store.load();
    expect(temporary.wallet).toBe(0);
    expect(store.saveIssue).toBe('unavailable');
    disk.deny(false);
    store.save(temporary);
    expect(store.saveIssue).toBe('changed');
    expect(disk.open().load()).toEqual(earned);
  });

  it('retries after a quota failure and tracks successive writes by this tab', () => {
    const disk = storageFixture();
    const store = disk.open();
    const start = store.load();
    store.save(start);
    disk.fill(true);
    store.save(earned);
    expect(store.saveIssue).toBe('unavailable');
    expect(disk.open().load()).toEqual(start);
    disk.fill(false);
    store.save(earned);
    store.save({ ...earned, wallet: 331 });
    expect(store.saveIssue).toBeNull();
    expect(disk.open().load().wallet).toBe(331);
  });

  it.each(['{"wallet":', '{"wallet":1}'])('protects unreadable bytes %s until backed up', (raw) => {
    const disk = storageFixture();
    disk.data.set(SAVE_KEY, raw);
    const store = disk.open();
    store.load();
    disk.fill(true);
    store.save(earned);
    expect(disk.data.get(SAVE_KEY)).toBe(raw);
    expect(store.saveIssue).toBe('unavailable');
    disk.fill(false);
    store.save(earned);
    expect(disk.data.get(SAVE_KEY + ':recovery')).toBe(raw);
    expect(disk.open().load()).toEqual(earned);
  });
});
