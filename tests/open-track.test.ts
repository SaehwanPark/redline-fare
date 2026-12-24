import { it, expect } from 'vitest';
import { slope } from '../dev/mountain/slope';
import { reverseRoute, TrackPosition } from '../src/shared/circuit/track';
import { circuitTiles } from '../src/shared/circuit/ribbon';
import { LapClock } from '../src/shared/circuit/timing';
import { CornerGuide } from '../src/shared/circuit/guide';
import { PracticeTimer } from '../src/shared/circuit/practice';

const track = slope(),
  back = reverseRoute(track);
it('reverses distances and the cross-section without moving the surface', () => {
  const twice = reverseRoute(back);
  const last = track.points.length - 1;
  for (const key of ['gates', 'recovery', 'sectors'] as const)
    expect(back[key]).toEqual(track[key].map((i) => last - i).reverse());
  expect(twice).toEqual({
    ...track,
    points: track.points.map((p) => ({ ...p, s: expect.closeTo(p.s, 9) })),
  });
  track.points.forEach((p, i) => {
    expect(back.points[last - i]).toEqual({
      ...p,
      s: track.length - p.s,
      left: p.right,
      right: p.left,
      grade: -p.grade,
      bank: -p.bank,
      rx: -p.rx,
      rz: -p.rz,
    });
  });
});
it('leaves both ends open for the approach and braking', () => {
  for (const road of [track, back]) {
    const tiles = circuitTiles(road);
    for (const side of ['floor', 'wall'] as const) {
      const faces = tiles.flatMap((t) => t[side].segments);
      expect(faces).toHaveLength((road.points.length - 1) * (side === 'floor' ? 1 : 2));
      expect(Math.max(...faces)).toBe(road.points.length - 2);
    }
    const drill = new PracticeTimer(road, { name: 'entry', from: 0, to: road.length });
    expect(road.points[drill.start]!.s).toBeLessThan(0);
    const guide = new CornerGuide(
      road,
      true,
      { lateral: [0, 9], braking: [0, 9], launch: 4 },
      'safe',
    );
    expect(guide.limits.every(Number.isFinite)).toBe(true);
    const loc = new TrackPosition(road, 0);
    for (const p of road.points) {
      loc.update(p);
      expect(loc.s).toBeCloseTo(p.s, 9);
      if (p.s >= road.length) {
        guide.update(loc, 35);
        expect(guide.direction).toBe(0);
      }
    }
  }
});
it('records the first crossing once and preserves invalidation through the finish', () => {
  for (const fault of [null, 'reverse', 'shortcut', 'recovery', 'outside'] as const) {
    const clock = new LapClock(track, 39);
    let tick = 0;
    for (let s = -2; s <= track.length + 5; s++) {
      if (s === 100 && fault === 'reverse')
        for (let j = 1; j < 7; j++) clock.advance(++tick, s - j, true, 1);
      if (s === 100 && fault === 'shortcut') s = Math.ceil(track.points[80]!.s) + 1;
      if (fault === 'recovery' && Math.ceil(track.points[259]!.s) === s) clock.recover(259);
      clock.advance(++tick, s, s !== 100 || fault !== 'outside', 1);
    }
    const end = clock.lastTick;
    expect(clock.finished).toBe(true);
    clock.advance(++tick, track.length - 1, true, 1);
    clock.advance(tick + 1, track.length + 1, true, 1);
    expect(clock.lastTick).toBe(end);
    expect(clock.lastFault).toBe(fault);
    expect(clock.valid).toBe(fault ? 0 : 1);
    expect(!!clock.best).toBe(!fault);
  }
});
