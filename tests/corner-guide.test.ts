import { describe, expect, it } from 'vitest';
import { guideProfile } from '../src/data/guide-profile';
import { eventSetup } from '../src/shared/circuit/events';
import { models } from '../src/shared/circuit/grid';
import {
  chooseGuide,
  guideMode,
  acceleration,
  CornerGuide,
  guidePaces,
  type GuidePace,
} from '../src/shared/circuit/guide';
import { circuitPreset, parseSetup, recordKey } from '../src/shared/circuit/setup';
import { TrackPosition } from '../src/shared/circuit/track';
import { DEFAULT_SETTINGS, STOCK_ASSISTS } from '../src/shared/driver-settings';
import { DEFAULT_UPGRADE_LOADOUT } from '../src/shared/upgrades';
import { readTrack } from '../dev/legends/run';

const setup = parseSetup({});
const stock = guideProfile(circuitPreset(setup), 'Sport', STOCK_ASSISTS);
const gp = readTrack('gp');
const at = (s: number) => gp.points.findIndex((p) => p.s >= s);
const turn = at(642);
const guide = (pace: GuidePace = 'sport') => new CornerGuide(gp, true, stock, pace);

describe('corner advice', () => {
  it('interpolates at actual speeds and stops at the measured endpoints', () => {
    expect([0, 15, 20, 105].map((speed) => acceleration([10, 8, 20, 12], speed))).toEqual([
      8, 10, 12, 12,
    ]);
    const tyres = guideProfile(
      circuitPreset({ ...setup, parts: { ...DEFAULT_UPGRADE_LOADOUT, tires: 2 } }),
      'Sport',
      STOCK_ASSISTS,
    );
    const brakes = guideProfile(
      circuitPreset({ ...setup, parts: { ...DEFAULT_UPGRADE_LOADOUT, brakes: 2 } }),
      'Sport',
      STOCK_ASSISTS,
    );
    expect(acceleration(tyres.lateral, 32)).toBeGreaterThan(acceleration(stock.lateral, 32));
    expect(brakes.lateral).toEqual(stock.lateral);
    expect(acceleration(brakes.braking, 60)).toBeGreaterThan(acceleration(stock.braking, 60));
    const reduced = guideProfile(circuitPreset(parseSetup({ car: 'rr_targa' })), 'Comfort', {
      ...STOCK_ASSISTS,
      stability: 0,
    });
    const normal = guideProfile(
      circuitPreset(parseSetup({ car: 'rr_targa' })),
      'Comfort',
      STOCK_ASSISTS,
    );
    expect(reduced.lateral.at(-1)!).toBeLessThan(normal.lateral.at(-1)!);
  });

  it('orders the three paces around complete laps for each stock model', () => {
    for (const model of models) {
      const profile = guideProfile(circuitPreset(eventSetup('gp', model)), 'Sport', STOCK_ASSISTS);
      const [safe, sport, limit] = guidePaces.map(
        (pace) => new CornerGuide(gp, true, profile, pace).limits,
      );
      expect(safe!.every((v, i) => v > 0 && v <= sport![i]! && sport![i]! <= limit![i]!)).toBe(
        true,
      );
      expect(safe![turn]).toBeLessThan(sport![turn]!);
      expect(sport![turn]).toBeLessThan(limit![turn]!);
    }
  });
  it('reads the grade, bank and a following hairpin through the timing line', () => {
    const test = readTrack('gp');
    const plan = () => new CornerGuide(test, true, stock, 'sport').limits;
    const before = at(480);
    for (const p of test.points) p.grade = -0.06;
    const downhill = plan();
    for (const p of test.points) p.grade = 0.06;
    const uphill = plan();
    expect(downhill[before]).toBeLessThan(uphill[before]!);
    for (const p of test.points) p.bank = -0.08;
    const banked = plan();
    for (const p of test.points) p.bank = 0.08;
    expect(banked[turn]).toBeGreaterThan(plan()[turn]!);
    // Rotate the closed polyline so the same hairpin straddles the seam.
    const offset = test.points[before]!.s;
    test.points.push(...test.points.splice(0, before));
    for (const p of test.points) {
      p.s = (p.s - offset + test.length) % test.length;
      p.bank = -0.08;
    }
    const shifted = plan();
    expect(shifted.at(-3)).toBeCloseTo(banked[before - 3]!, 3);
    expect(shifted[0]).toBeCloseTo(banked[before]!, 3);
  });
  it('warns earlier at safe pace and clears the previous turn on disable or exit', () => {
    const loc = new TrackPosition(gp, 0);
    const first = guidePaces.map((pace) => {
      const g = guide(pace);
      for (let i = 0; i < turn; i++) {
        loc.index = i;
        loc.s = gp.points[i]!.s;
        g.update(loc, 38);
        if (g.brake) {
          expect(g.direction).toBe(1);
          const at = g.distance;
          g.enabled = false;
          g.update(loc, 38);
          expect([g.brake, g.direction, g.distance, g.targetKmh]).toEqual([false, 0, 0, 0]);
          return at;
        }
      }
      throw Error('Missing approach');
    });
    expect(first[0]).toBeGreaterThan(first[1]!);
    expect(first[1]).toBeGreaterThan(first[2]!);
    const g = guide();
    loc.index = at(4080);
    loc.s = gp.points[loc.index]!.s + 0.2;
    g.update(loc, 29);
    expect(g.brake).toBe(false);
  });
  it('maps legacy settings to compact and restores preview from off without changing pace', () => {
    expect(guideMode(parseSetup({ guide: false }))).toBe('off');
    expect(guideMode(parseSetup({ guide: true }))).toBe('compact');
    expect(guideMode(parseSetup({ guide: true, guideDetail: 'true' }))).toBe('compact');
    const detail = parseSetup({ ...setup, ...chooseGuide(setup, 'detail'), guidePace: 'safe' });
    const off = chooseGuide(detail, 'off');
    expect(guideMode({ ...off, guide: true })).toBe('detail');
    expect(guideMode(eventSetup('south', 'evo', detail))).toBe('detail');
    expect(guideMode(chooseGuide(detail, 'compact'))).toBe('compact');
    expect(recordKey(setup, 1, DEFAULT_SETTINGS)).toBe(recordKey(detail, 1, DEFAULT_SETTINGS));
  });
  it('previews a second bend across a lap, never across a mountain finish', () => {
    for (const track of [gp, readTrack('haruna')]) {
      let done = false;
      const g = new CornerGuide(track, true, stock, 'sport', () => done);
      const last = g['corners'].at(-1)!;
      const loc = new TrackPosition(track, last - 2);
      loc.s = track.points[loc.index]!.s;
      g.update(loc, 37);
      expect(g.direction).not.toBe(0);
      expect(g.nextDistance > 0).toBe(track.closed);
      expect(g.nextDirection !== 0).toBe(track.closed);
      if (track.closed) {
        expect(g.nextDirection).toBe(1);
        expect(g.nextSeverity).toBe(3);
        expect(g.nextDistance).toBeGreaterThan(track.length - track.points[last]!.s);
      }
      done = true;
      g.update(loc, 37);
      expect(g.enabled).toBe(true);
      expect([
        g.visible,
        g.brake,
        g.direction,
        g.targetKmh,
        g.nextDirection,
        g.nextDistance,
      ]).toEqual([false, false, 0, 0, 0, 0]);
      done = false;
      g.update(loc, 37);
      expect(g.direction).not.toBe(0);
    }
  });
  it('keeps older guide preferences, event defaults and lap keys independent of pace', () => {
    const off = parseSetup({ guide: false, guidePace: 'unknown' });
    expect(off).toMatchObject({ guide: false, guidePace: 'sport' });
    const fast = parseSetup({ guidePace: 'limit' });
    expect(eventSetup('south', 'evo', fast).guidePace).toBe('limit');
    expect(recordKey(fast, 1, DEFAULT_SETTINGS)).toBe(recordKey(off, 1, DEFAULT_SETTINGS));
  });
});
