import { expect, it } from 'vitest';
import lab from '../dev/circuit/lab.json';
import { LapClock, timeAt } from '../src/shared/circuit/timing';
import { parseTrack, TrackPosition } from '../src/shared/circuit/track';
import { FixedTimestepLoop } from '../src/core/fixed-loop';
import { recordKey, parseSetup } from '../src/shared/circuit/setup';
import { DEFAULT_SETTINGS } from '../src/shared/driver-settings';
const track = parseTrack(lab, 'lab');
function lap(hz: number) {
  const c = new LapClock(track, 479),
    loop = new FixedTimestepLoop();
  let tick = 0;
  const advance = () => {
    tick++;
    c.advance(tick, (track.points[479]!.s + tick * 0.7) % track.length, true, 1);
  };
  while (!c.valid && tick < 3000) loop.advance(1 / hz, advance);
  return c;
}
it('interpolates flying passes, sector splits and distance delta independent of frame rate', () => {
  const c = lap(20);
  expect(c.valid).toBe(1);
  expect(c.last).toBeCloseTo(track.length / 0.7 / 120, 8);
  expect(c.best).toEqual(lap(120).best);
  expect(timeAt(c.best!, 321.5, track.length)).toBeCloseTo(321.5 / 0.7 / 120, 8);
  expect(c.lastSplits.reduce((a, b) => a + b)).toBeCloseTo(c.last);
});
it('rejects bad gates, allows a new lap and never counts stationary or reverse crossings', () => {
  const c = new LapClock(track, 479);
  const end = track.length;
  c.advance(1, end - 0.5, true, 1);
  c.advance(2, 0.1, true, 6);
  expect(c.lap).toBe(0);
  c.advance(3, end - 0.1, true, 1);
  c.advance(4, 0.1, true, 1);
  c.advance(5, 0.1, true, 1);
  expect(c.lap).toBe(1);
  c.advance(6, end - 0.1, true, 1);
  expect(c.fault).toBe('reverse');
  c.advance(7, 0.2, true, 1);
  c.advance(8, 25, true, 1);
  expect(c.fault).toBe('shortcut');
  c.recover(479);
  expect(c.fault).toBe('recovery');
  let tick = 9;
  for (let x = end - 2; x < 3 * end + 0.5; x += 0.5) {
    const s = x % end;
    c.advance(tick++, s, x < end || x > 2 * end || s > 10, 1);
  }
  expect(c.valid).toBe(1);
  expect(c.lastFault).toBeNull();
});
it('keeps location on the prior deck and distinguishes setup keys', () => {
  const loc = new TrackPosition(track, 0);
  loc.update({ ...track.points[0]!, y: 10 });
  expect(loc.height).toBeGreaterThan(8);
  const s = parseSetup(null),
    key = recordKey(s, 1, DEFAULT_SETTINGS);
  expect(recordKey({ ...s, mode: 'Drift' }, 1, DEFAULT_SETTINGS)).not.toBe(key);
  expect(recordKey(s, 2, DEFAULT_SETTINGS)).not.toBe(key);
});
it('compares individual sectors with the same best lap and hides unfinished or invalid times', () => {
  const c = lap(60);
  const ref = c.best!;
  let tick = c.lastTick;
  const start = (track.points[479]!.s + tick * 0.7) % track.length;
  expect(c.sectorTime(0)).toBeNull();
  for (let s = start + 0.6; c.sector < 2 && s < track.length; s += 0.6)
    c.advance(++tick, s, true, 1);
  expect(c.sector).toBe(2);
  expect(c.sectorTime(0)! + c.sectorTime(1)!).toBeCloseTo(c.split, 6);
  expect(c.sectorDelta(1)).toBeCloseTo(c.sectorTime(1)! - ref.splits[1]!, 6);
  expect(c.sectorDelta(1)).toBeGreaterThan(0);
  expect(c.sectorDelta(2)).toBeNull();
  c.recover(10);
  expect(c.sectorTime(0)).toBeNull();
  expect(c.sectorDelta(1)).toBeNull();
  expect(c.best).toBe(ref);
});
it('reports the timing line at zero even if the previous segment also ends there', () => {
  const loc = new TrackPosition(track, track.points.length - 1);
  loc.update(track.points[0]!);
  expect(loc.s).toBe(0);
  expect(loc.index).toBe(0);
});
