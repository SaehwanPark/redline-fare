import { describe, expect, it } from 'vitest';
import { CompetitionBook, competitionKeys } from '../src/competition-store';
import { calendar, newCrown } from '../src/shared/circuit/championship';
import { isRivals, rivals, type Challenge } from '../src/shared/circuit/rivals';

function device() {
  const files = new Map([
    ['drive-lets-drive:circuit:v1', 'solo'],
    ['drive-lets-drive:lap:gp', 'best'],
  ]);
  const port = {
    full: false,
    getItem(key: string) {
      return files.get(key) ?? null;
    },
    removeItem(key: string) {
      files.delete(key);
    },
    setItem(key: string, value: string) {
      if (this.full) throw new Error('Quota');
      files.set(key, value);
    },
  };
  return { files, port, open: () => new CompetitionBook(() => port) };
}
const win: Challenge = { rival: 0, leader: 1, winner: 0, reason: 'pass', round: 1 };
const lost: Challenge = { ...win, winner: 1, reason: 'breakaway' };
const heats = calendar.map((id) => ({ id, times: [2, 1, 4, 3], ranks: [2, 1, 4, 3] }));
describe('Competition results', () => {
  it('resumes each race with a fixed model, and ignores duplicate delivery', () => {
    const disk = device();
    let book = disk.open();
    for (const [i, heat] of heats.entries()) {
      const series = book.results.crown ?? newCrown('one', 26003);
      expect(book.recordHeat(series, heat)).toBe(true);
      const saved = [...disk.files];
      expect(book.recordHeat(series, heat)).toBe(false);
      expect([...disk.files]).toEqual(saved);
      book = disk.open();
      expect(book.results.crown).toEqual({ ...series, heats: heats.slice(0, i + 1) });
    }
    expect(disk.files.get('drive-lets-drive:circuit:v1')).toBe('solo');
    expect(disk.files.get('drive-lets-drive:lap:gp')).toBe('best');
    expect(disk.files.size).toBe(4);
  });
  it('unlocks only the next opponent, once, and keeps previous victories on rematch', () => {
    const disk = device();
    for (const i of rivals.keys()) {
      const book = disk.open();
      expect(book.results.rivals.cleared).toBe(i);
      expect(book.recordRival({ ...win, rival: i + 1 })).toBe(false);
      expect(book.recordRival({ ...lost, rival: i })).toBe(false);
      expect(book.recordRival({ ...win, rival: i })).toBe(true);
      expect(book.recordRival({ ...win, rival: i })).toBe(false);
      expect(book.recordRival({ ...lost, rival: i })).toBe(false);
      expect(disk.open().results.rivals.cleared).toBe(i + 1);
    }
    expect(isRivals({ cleared: 1, last: [{ ...win, round: 2 }] })).toBe(false);
    expect(isRivals({ cleared: 0, last: [win] })).toBe(false);
    expect(isRivals({ cleared: 1, last: [] })).toBe(false);
  });
  it('falls back to the last good event and requests a fresh start if both are invalid', () => {
    const disk = device();
    const book = disk.open();
    book.recordRival(win);
    const older = disk.open().results;
    book.recordHeat(newCrown('gt2'), heats[0]!);
    const [a, b] = competitionKeys;
    disk.files.set(b, disk.files.get(b)!.replace('gt2', 'gt3'));
    expect(disk.open().notice).toBe('recovered');
    expect(disk.open().results).toEqual(older);
    disk.files.set(b, '{');
    disk.files.set(a, disk.files.get(a)!.replace('"version":1', '"version":2'));
    const empty = disk.open();
    expect(empty.notice).toBe('invalid');
    expect(empty.recordHeat(newCrown('gt2'), heats[0]!)).toBe(false);
    expect(disk.files.get(b)).toBe('{');
    empty.startFresh();
    expect(empty.notice).toBe('saved');
    expect(disk.open().notice).toBe('saved');
    expect(disk.open().results.crown).toBeNull();
    expect(disk.open().results.rivals.cleared).toBe(0);
  });
  it('retains unreadable slots until an explicit reset succeeds, even after a quota error', () => {
    const disk = device();
    for (const key of competitionKeys) disk.files.set(key, 'broken');
    const book = disk.open();
    disk.port.full = true;
    book.startFresh();
    expect(book.notice).toBe('tab');
    for (const key of competitionKeys) expect(disk.files.get(key)).toBe('broken');
    disk.port.full = false;
    book.retry();
    expect(disk.open().notice).toBe('saved');
    expect(disk.open().results).toEqual(book.results);
    expect(disk.files.get('drive-lets-drive:circuit:v1')).toBe('solo');
  });
  it('keeps tab progress and can retry a failed write without rescoring', () => {
    const disk = device();
    const book = disk.open();
    book.recordRival(win);
    disk.port.full = true;
    book.recordHeat(newCrown('gt2'), heats[0]!);
    expect(book.notice).toBe('tab');
    book.recordHeat(book.results.crown!, heats[1]!);
    expect(book.results.crown?.heats.length).toBe(2);
    expect(disk.open().results.crown).toBeNull();
    disk.port.full = false;
    book.retry();
    expect(book.notice).toBe('saved');
    expect(disk.open().results).toEqual(book.results);
    book.resetCrown();
    expect(disk.open().results.rivals.cleared).toBe(1);
    expect(disk.open().results.crown).toBeNull();
  });
  it('leaves newer results from another tab intact', () => {
    const disk = device();
    const first = disk.open(),
      second = disk.open();
    first.recordRival(win);
    second.recordRival(lost);
    expect(second.notice).toBe('conflict');
    expect(disk.open().results).toEqual(first.results);
    expect(second.results.rivals.cleared).toBe(0);
    expect(
      new CompetitionBook(() => {
        throw Error('Storage disabled');
      }).notice,
    ).toBe('tab');
  });
});
