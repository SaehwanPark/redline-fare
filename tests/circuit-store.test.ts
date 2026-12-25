import { afterEach, expect, it, vi } from 'vitest';
import { readLap, writeLap, readSetup } from '../src/circuit-store';
import { DEFAULT_SETTINGS } from '../src/shared/driver-settings';
import { parseSetup, recordKey } from '../src/shared/circuit/setup';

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

it('keeps legacy vehicle choices visible when a filter is missing or inconsistent', () => {
  const legacy = {
    car: 'rr_classic',
    mode: 'Comfort',
    parts: { turbo: 2, tires: 1, suspension: 0, brakes: 1 },
    group: 'legends',
    legend: 'one',
  };
  for (const filter of [undefined, 'all', 'road', 'other', false]) {
    expect(parseSetup({ ...legacy, filter })).toMatchObject({ ...legacy, filter: 'all' });
  }
  expect(parseSetup({ ...legacy, filter: 'legends' }).filter).toBe('legends');
  expect(parseSetup({ ...legacy, filter: 'legends', legend: 'unknown' })).toMatchObject({
    group: 'road',
    filter: 'all',
    car: legacy.car,
    parts: legacy.parts,
  });
});

it('keeps the same lap and ghost key while changing how races finish', () => {
  for (const group of ['road', 'legends']) {
    const s = parseSetup({ group, attack: true });
    const key = recordKey(s, 1, DEFAULT_SETTINGS);
    expect(recordKey(s, 1, { ...DEFAULT_SETTINGS, waitForFinish: true })).toBe(key);
  }
});
