import { afterEach, expect, it, vi } from 'vitest';
import { RivalStore } from '../src/mountain-rival-store';
import { DEFAULT_SETTINGS } from '../src/shared/driver-settings';
import { slope } from '../dev/mountain/slope';
import { RivalSeries, type RivalLeg, type RivalResult } from '../src/shared/mountain-rivals';

function series() {
  return new RivalSeries('gc8', 'evo6', 'late_night');
}
function verdict(leg: RivalLeg, win: number): RivalResult {
  const winner = win === 0 ? -1 : win > 0 ? 0 : 1;
  return {
    decision: win === 0 ? 'swap' : winner === leg.duel.leader ? 'breakaway' : 'pass',
    winner,
  };
}

it('scores all 81 four-leg outcomes in both directions and mirrors standings', () => {
  for (let i = 0; i < 81; i++) {
    const seq = Array.from({ length: 4 }, (_, p) => (Math.floor(i / 3 ** p) % 3) - 1);
    const a = series(),
      b = new RivalSeries('evo6', 'gc8', 'late_night');
    for (const [index, win] of seq.entries()) {
      for (const s of [a, b]) {
        const leg = s.begin();
        expect(leg).toMatchObject({
          index,
          uphill: index >= 2,
          drill: null,
          car: s.car,
          time: s.time,
          duel: { rule: 'breakaway', leader: [1, 0, 1, 0][index], opponent: s.opponent },
        });
        const r = verdict(leg, s === a ? win : -win);
        expect(s.settle(leg, r)).toBe(true);
        expect(s.settle(leg, r)).toBe(false);
      }
    }
    const wins = seq.filter((x) => x > 0).length,
      losses = seq.filter((x) => x < 0).length;
    expect(a.score).toEqual([wins, losses]);
    expect(b.score).toEqual([losses, wins]);
    expect(a.result).toBe(wins > losses ? 'win' : wins < losses ? 'loss' : 'draw');
    expect(b.result).toBe(wins > losses ? 'loss' : wins < losses ? 'win' : 'draw');
  }
});
it('replays a simultaneous DQ once without awarding a stale point and stops on retirement', () => {
  const s = series();
  const first = s.begin();
  expect(s.settle(first, { decision: 'both', winner: -1 })).toBe(true);
  const replay = s.begin();
  expect(replay).toEqual(first);
  expect(s.settle(first, { decision: 'shortcut', winner: 1 })).toBe(false);
  for (const decision of ['recovery', 'reverse', 'shortcut'] as const)
    expect(s.settle(decision === 'recovery' ? replay : s.begin(), { decision, winner: 0 })).toBe(
      true,
    );
  expect(s.score).toEqual([3, 0]);
  expect(s.settle(s.begin(), { decision: 'retire', winner: 1 })).toBe(true);
  expect(s.score).toEqual([3, 0]);
  expect(s.result).toBe('loss');
  expect(() => s.begin()).toThrow();
});

afterEach(() => vi.unstubAllGlobals());
it('checks both cars, course version and past decisions before resuming, and survives quota failures', () => {
  const track = slope(),
    s = series();
  let raw = '',
    fail = false;
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => (key === 'drive-lets-drive:mountain-rivals:v1' ? raw || null : null),
    setItem: (key: string, v: string) => {
      if (fail) throw new DOMException('full', 'QuotaExceededError');
      expect(key).toBe('drive-lets-drive:mountain-rivals:v1');
      raw = v;
    },
  });
  const store = new RivalStore(track, DEFAULT_SETTINGS);
  expect(store.last).toBeNull();
  s.settle(s.begin(), { decision: 'pass', winner: 0 });
  s.settle(s.begin(), { decision: 'swap', winner: -1 });
  store.save(s);
  const copy = raw;
  const resumed = new RivalStore(track, DEFAULT_SETTINGS).last!;
  expect(resumed.score).toEqual([1, 0]);
  const up = resumed.begin();
  expect(up).toMatchObject({ uphill: true, car: 'gc8', duel: { opponent: 'evo6', leader: 1 } });
  expect(new RivalStore({ ...track, version: 7 }, DEFAULT_SETTINGS).last).toBeNull();
  for (const damaged of [
    '{',
    copy.replace('gc8', 'r32'),
    copy.replace('evo6', 'nsx'),
    copy.replace('pass', 'reverse'),
    copy.replace('swap', 'both'),
    copy.replace('late_night', 'midday'),
  ]) {
    raw = damaged;
    expect(new RivalStore(track, DEFAULT_SETTINGS).last).toBeNull();
  }
  raw = copy;
  fail = true;
  resumed.settle(up, { decision: 'breakaway', winner: 1 });
  store.save(resumed);
  expect(store.temporary).toBe(true);
  expect(store.last!.score).toEqual([1, 1]);
  expect(raw).toBe(copy);
  fail = false;
  resumed.settle(resumed.begin(), { decision: 'swap', winner: -1 });
  store.save(resumed);
  expect(store.temporary).toBe(false);
  expect(new RivalStore(track, DEFAULT_SETTINGS).last!.result).toBe('draw');
});
