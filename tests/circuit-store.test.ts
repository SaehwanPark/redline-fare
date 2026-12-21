import { afterEach, expect, it, vi } from 'vitest';
import { readLap, writeLap, readSetup } from '../src/circuit-store';
import { parseSetup } from '../src/shared/circuit/setup';

afterEach(() => vi.unstubAllGlobals());
it('does not replace a faster lap, rejects corrupt splits and treats quota failure as nonfatal', () => {
  const lap = { time: 5, trace: [0, 2, 3, 5], splits: [1, 2, 2] };
  let json = '';
  vi.stubGlobal('localStorage', {
    getItem: () => json,
    setItem: (_: string, s: string) => {
      json = s;
    },
  });
  expect(writeLap('key', 30, lap)).toBe(true);
  expect(writeLap('key', 30, { ...lap, time: 6 })).toBe(true);
  expect(readLap('key', 30)).toEqual(lap);
  for (const bad of [
    { ...lap, splits: [1, 2, 4] },
    { ...lap, trace: [0, 3, 2, 5] },
    null,
    {},
    '',
  ]) {
    json = JSON.stringify(bad);
    expect(readLap('key', 30)).toBeNull();
  }
  json = '{';
  expect(readSetup()).toEqual(parseSetup(null));
  vi.stubGlobal('localStorage', {
    getItem() {
      throw Error('blocked');
    },
    setItem() {
      throw Error('quota');
    },
  });
  expect(writeLap('key', 30, lap)).toBe(false);
  expect(readLap('key', 30)).toBeNull();
});
