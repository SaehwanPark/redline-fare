import { describe, expect, it } from 'vitest';
import {
  ghostChoice,
  medal,
  nextGhost,
  referenceId,
  targetCar,
} from '../src/shared/circuit/challenge';
import { legends, records } from '../src/shared/circuit/legends';
import { courses, parseSetup, recordKey } from '../src/shared/circuit/setup';
import { DEFAULT_SETTINGS } from '../src/shared/driver-settings';

// Exercise even the two binary64 values which display as the same millisecond.
function adjacent(t: number, offset: bigint) {
  const v = new Float64Array([t]),
    bits = new BigUint64Array(v.buffer);
  bits[0] = bits[0]! + offset;
  return v[0]!;
}
describe('Legends record challenges', () => {
  for (const car of legends)
    it(car + ' awards the faster side of each inclusive boundary, except a record tie', () => {
      const target = records[car];
      const bands = ['Legend', 'Platinum', 'Gold', 'Silver', 'Bronze', null];
      for (const [i, percent] of [100, 101, 105, 110, 120].entries()) {
        const t = (Math.round(target * 1000) * percent) / 100000;
        expect(medal(car, adjacent(t, -1n), true)).toBe(bands[i]);
        expect(medal(car, t, true)).toBe(bands[i === 0 ? 1 : i]);
        expect(medal(car, adjacent(t, 1n), true)).toBe(bands[i + 1]);
        expect(medal(car, t, false)).toBeNull();
      }
      for (const t of [NaN, -1, 0, Infinity]) expect(medal(car, t, true)).toBeNull();
      expect(medal(car, target - 1, false)).toBeNull();
    });
  it('requires a full north time attack and a recognized fixed setup', () => {
    const s = parseSetup({ id: 'north', group: 'legends', legend: 'evo' });
    expect(targetCar(s)).toBe('evo');
    for (const other of [
      { id: 'gp' },
      { id: 'south' },
      { attack: false },
      { practice: 0 },
      { group: 'road' },
      { legend: 'oops' },
    ]) {
      expect(targetCar(parseSetup({ ...s, ...other }))).toBeNull();
    }
  });
  it('leaves the road key byte-identical and isolates the five stock challenges from road tuning', () => {
    const s = parseSetup({ id: 'north' });
    const key = recordKey(s, 1, DEFAULT_SETTINGS);
    expect(key).toBe(
      'drive-lets-drive:lap:north:1:3:ff_compact:Sport:0:0:0:0:100:100:100:keyboard:100:75',
    );
    const ids = new Set<string>();
    for (const { id } of courses)
      for (const legend of legends) {
        const a = parseSetup({ ...s, group: 'legends', id, legend });
        const k = recordKey(a, 1, DEFAULT_SETTINGS);
        expect(k).toContain(referenceId(id, 1, legend));
        expect(k).not.toBe(key);
        expect(k).not.toBe(recordKey(a, 2, DEFAULT_SETTINGS));
        expect(k).toBe(
          recordKey(
            { ...a, mode: 'Drift', parts: { ...a.parts, tires: 2 }, legendGhost: 'off' },
            1,
            { ...DEFAULT_SETTINGS, assists: { ...DEFAULT_SETTINGS.assists, stability: 0 } },
          ),
        );
        ids.add(k);
      }
    expect(ids.size).toBe(15);
  });
  it('migrates the road toggle and cycles each group independently', () => {
    const a = parseSetup({
      ghost: false,
      group: 'legends',
      legend: 'one',
      legendGhost: 'personal',
    });
    expect(ghostChoice(a)).toBe('personal');
    expect(ghostChoice(nextGhost(a))).toBe('ai');
    expect(ghostChoice(nextGhost(nextGhost(a)))).toBe('off');
    expect(ghostChoice({ ...a, group: 'road' })).toBe('off');
    const road = nextGhost({ ...a, group: 'road' });
    expect(ghostChoice(road)).toBe('personal');
    expect(ghostChoice(nextGhost(road))).toBe('ai');
    expect(ghostChoice(nextGhost(nextGhost(road)))).toBe('off');
    expect(ghostChoice(parseSetup(nextGhost(road)))).toBe('ai');
    expect(ghostChoice({ ...nextGhost(road), group: 'legends' })).toBe('personal');
  });
});
