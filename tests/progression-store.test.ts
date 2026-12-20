import { describe, expect, it } from 'vitest';
import { ProgressionStore, SAVE_KEY } from '../src/progression-store';
import { createInitialProgression } from '../src/shared/progression';

function storageFixture() {
  const data = new Map<string, string>();
  let denied = false;
  let full = false;
  let rejectMain = false;
  function storage() {
    if (denied) throw new Error('access denied');
    return {
      getItem: (key: string) => data.get(key) ?? null,
      removeItem: (key: string) => data.delete(key),
      setItem(key: string, value: string) {
        if (full || (rejectMain && key === SAVE_KEY)) throw new Error('storage full');
        data.set(key, value);
      },
    };
  }
  return {
    data,
    open: () => new ProgressionStore(storage),
    deny: (value: boolean) => (denied = value),
    fill: (value: boolean) => (full = value),
    failCommit: (value: boolean) => (rejectMain = value),
  };
}

describe('Philadelphia browser saves', () => {
  const earned = createInitialProgression('ff_compact', 86);

  it('moves old saves and recovery slots without overwriting newer data', () => {
    const disk = storageFixture();
    const old = 'philly-fare:progression:v1';
    disk.data.set(old, JSON.stringify(earned));
    disk.data.set(old + ':previous', JSON.stringify(earned));
    disk.data.set(old + ':recovery', '{broken');
    const store = disk.open();
    expect(store.load()).toEqual(earned);
    expect(store.previous()).toEqual(earned);
    expect(disk.data.get('redline-fare:progression:v1')).toBe(JSON.stringify(earned));
    expect(disk.data.get(SAVE_KEY + ':recovery')).toBe('{broken');
    expect(disk.data.has(old)).toBe(false);
    disk.data.set(old, JSON.stringify(createInitialProgression()));
    expect(store.load()).toEqual(earned);
  });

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

describe('confirmed replacement of Philadelphia progress', () => {
  const start = createInitialProgression();
  const next = createInitialProgression('fr_coupe', 330);

  it('keeps the prior state across reload, including when switching back', () => {
    const disk = storageFixture();
    const store = disk.open();
    store.load();
    store.save(start);
    expect(store.restore(next)).toBeNull();
    expect(disk.open().load()).toEqual(next);
    expect(disk.open().previous()).toEqual(start);
    expect(store.restore(start)).toBeNull();
    expect(disk.open().previous()).toEqual(next);
    store.save(next);
    expect(store.saveIssue).toBeNull();
    expect(disk.open().load()).toEqual(next);
  });

  it('keeps the original record when a tab writes after preview or the disk is full', () => {
    const disk = storageFixture();
    const store = disk.open();
    store.load();
    store.save(start);
    disk.fill(true);
    expect(store.restore(next)).toBe('unavailable');
    expect(disk.open().load()).toEqual(start);
    disk.fill(false);
    const newer = createInitialProgression('rr_classic', 85);
    const second = disk.open();
    second.load();
    second.save(newer);
    expect(store.restore(next)).toBe('changed');
    expect(disk.open().load()).toEqual(newer);
    expect(store.previous()).toBeNull();
  });

  it('keeps both current and previous records if only the final write fails', () => {
    const disk = storageFixture();
    const store = disk.open();
    store.load();
    store.save(start);
    store.restore(next);
    disk.failCommit(true);
    expect(store.restore(start)).toBe('unavailable');
    expect(disk.open().load()).toEqual(next);
    expect(store.previous()).toEqual(start);
  });

  it('preserves invalid original bytes separately from an earlier valid save', () => {
    const disk = storageFixture();
    const store = disk.open();
    store.load();
    store.save(start);
    store.restore(next);
    disk.data.set(SAVE_KEY, '{broken');
    store.load();
    expect(store.unreadable).toBe(true);
    expect(store.restore(next)).toBeNull();
    expect(store.unreadable).toBe(false);
    expect(disk.data.get(SAVE_KEY + ':recovery')).toBe('{broken');
    expect(store.previous()).toEqual(start);
  });
});

it('preserves each stage across reloads, backups, restores and failed writes', async () => {
  const { encodeBackup, decodeBackup } = await import('../src/shared/save-backup');
  const disk = storageFixture();
  const store = disk.open();
  const learner = store.load();
  expect(learner.license).toBe('learner');
  expect(store.completeExam(learner, 'road')).toBe(learner);
  const skills = store.completeExam(learner, 'skills');
  expect(skills.license).toBe('skills');
  expect(disk.open().load()).toEqual(skills);
  disk.fill(true);
  const issued = store.completeExam(skills, 'road');
  expect(issued.license).toBe('issued');
  expect(store.saveIssue).toBe('unavailable');
  expect(store.completeExam(issued, 'skills')).toBe(issued);
  disk.fill(false);
  expect(disk.open().load()).toEqual(skills);
  const other = disk.open();
  other.load();
  other.save(learner);
  store.save(issued);
  expect(store.saveIssue).toBe('changed');
  expect(store.load()).toEqual(learner);
  for (const stage of [skills, issued, learner]) {
    const result = await decodeBackup(await encodeBackup(stage));
    expect(result.ok && result.progress).toEqual(stage);
    const prev = disk.open().load();
    expect(store.restore(stage)).toBeNull();
    expect(store.previous()).toEqual(prev);
    expect(disk.open().load()).toEqual(stage);
  }
});

it('grants existing drivers a license only after validating the old local record', () => {
  const disk = storageFixture();
  const { schema, license, ...old } = createInitialProgression('ff_compact', 78);
  expect([schema, license]).toEqual([2, 'learner']);
  disk.data.set(SAVE_KEY, JSON.stringify(old));
  expect(disk.open().load()).toEqual({ ...old, schema: 2, license: 'issued' });
  const upgradesByVehicle = {
    ...old.upgradesByVehicle,
    ff_compact: { ...old.upgradesByVehicle.ff_compact, badPart: 1 },
  };
  for (const bad of [
    { ...old, upgradesByVehicle },
    { ...old, schema },
    { ...old, license },
    { ...old, wallet: -1 },
  ]) {
    disk.data.set(SAVE_KEY, JSON.stringify(bad));
    const store = disk.open();
    expect(store.load().license).toBe('learner');
    expect(store.unreadable).toBe(true);
  }
});
