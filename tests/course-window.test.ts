import { describe, it, expect } from 'vitest';
import { readTrack } from '../dev/legends/run';
import { CourseMapStore, COURSE_MAP_KEY } from '../src/course-map-store';
import { CourseWindow } from '../src/shared/circuit/course-window';
import { TrackPosition, reverseRoute } from '../src/shared/circuit/track';
import { mountainSection, drills } from '../src/shared/mountain';
import { SETTINGS_KEY } from '../src/settings-store';

const down = readTrack('haruna');
describe('mountain route window', () => {
  for (const track of [down, reverseRoute(down)]) {
    const { points, direction } = track;
    it('follows measured distances without closing ' + direction, () => {
      const m = new CourseWindow(track),
        loc = new TrackPosition(track, 0);
      for (const d of [null, ...drills]) {
        const section = mountainSection(track, d);
        for (const s of [
          points[0]!.s,
          section.from - 20,
          section.from,
          section.to - 1,
          section.to,
          points.at(-1)!.s,
        ]) {
          loc.s = s;
          for (const speed of [0, 30, 60]) {
            m.update(loc, speed, section.from, section.to);
            const ahead = speed === 0 ? 150 : speed === 30 ? 275 : 400;
            expect(m.distances[0]).toBeCloseTo(Math.max(points[0]!.s, s - 0.3 * ahead));
            expect(m.distances[m.count - 1]).toBeCloseTo(Math.min(points.at(-1)!.s, s + ahead));
            expect(m.distances[m.split]).toBeCloseTo(loc.s);
            expect(m.at(m.start)).toBe(m.start >= m.from && m.start <= m.to);
            expect(m.at(m.finish)).toBe(m.finish >= m.from && m.finish <= m.to);
            expect(m.at(s < 500 ? track.length : 0)).toBe(false);
          }
        }
      }
    });
    it('does not jump to the neighbouring level of the switchbacks ' + direction, () => {
      const map = new CourseWindow(track),
        loc = new TrackPosition(track, 0);
      // The two centre lines are just 21.96 m apart in plan, but are
      // 6.03 m apart vertically and 166.43 m apart along the route.
      const first = direction === 'forward' ? 772 : points.length - 1 - 828;
      const next = first + 56,
        a = points[first]!,
        b = points[next]!;
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(22);
      expect(Math.abs(a.y - b.y)).toBeGreaterThan(6);
      loc.update(a, first);
      map.update(loc, 0, 0, track.length);
      expect(map.at(b.s)).toBe(false);
      map.update(loc, 40, 0, track.length);
      expect(map.at(b.s)).toBe(true);
      expect(map.here).toBeCloseTo(a.s);
      for (let i = first + 1; i <= next; i++) {
        const before = map.here;
        loc.update(points[i]!);
        map.update(loc, 40, 0, track.length);
        expect(map.here - before).toBeGreaterThan(0);
        expect(map.here - before).toBeLessThan(4);
      }
      expect(map.here).toBeCloseTo(b.s);
    });
    it('points along the road at every measured station ' + direction, () => {
      const m = new CourseWindow(track),
        loc = new TrackPosition(track, 0);
      for (const [index, p] of points.entries()) {
        loc.update(p, index);
        m.update(loc, 40, 0, track.length);
        if (
          Math.abs(m.here - p.s) > 0.001 ||
          Math.abs(m.rx - p.rx) > 0.001 ||
          Math.abs(m.rz - p.rz) > 0.001
        )
          throw Error(direction + ' ' + index);
        m.project(p.x + p.rz, p.z - p.rx);
        if (m.py >= m.y[m.split]! || Math.abs(m.px - m.x[m.split]!) > 0.01)
          throw Error('heading ' + index);
        for (let j = 1; j < m.count; j++) {
          const gap = m.distances[j]! - m.distances[j - 1]!;
          if (
            gap <= 0 ||
            gap > 8.01 ||
            m.x[j]! < 14 ||
            m.x[j]! > 196 ||
            m.y[j]! < 14 ||
            m.y[j]! > 134
          )
            throw Error('path ' + [index, j, gap]);
        }
      }
    });
  }
  it('saves a device preference without overwriting navigation and survives quota errors', () => {
    const values = new Map([[SETTINGS_KEY, '{"guide":false}']]);
    const storage = () => ({
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => {
        values.set(k, v);
      },
    });
    const store = new CourseMapStore(storage);
    expect(store.enabled).toBe(true);
    store.toggle();
    expect(values.get(COURSE_MAP_KEY)).toBe('false');
    expect(new CourseMapStore(storage).enabled).toBe(false);
    expect(values.get(SETTINGS_KEY)).toBe('{"guide":false}');
    const offline = new CourseMapStore(() => {
      throw Error('read only');
    });
    offline.toggle();
    expect(offline).toMatchObject({ enabled: false, temporary: true });
  });
});

describe('circuit route window', () => {
  for (const id of ['gp', 'north', 'south']) {
    it('rotates continuously across the timing line at ' + id, () => {
      const track = readTrack(id),
        { points, length } = track;
      const m = new CourseWindow(track),
        loc = new TrackPosition(track, 0);
      let rx = points.at(-1)!.rx,
        rz = points.at(-1)!.rz;
      for (let i = 0; i <= 2 * points.length; i++) {
        const j = i % points.length,
          p = points[j]!;
        loc.update(p, j);
        m.update(loc, 50, 0, length);
        if (rx * m.rx + rz * m.rz <= 0.85 || Math.abs(m.to - m.from - 520) > 0.001)
          throw Error(id + ' ' + i);
        rx = m.rx;
        rz = m.rz;
        for (let k = 1; k < m.count; k++) {
          const gap = m.distances[k]! - m.distances[k - 1]!;
          if (
            gap <= 0 ||
            gap > 8.01 ||
            Math.hypot(m.x[k]! - m.x[k - 1]!, m.y[k]! - m.y[k - 1]!) > 6
          )
            throw Error(id + ' ' + [i, k, gap]);
        }
      }
      for (const s of [length - 10, length - 0.01, 0, 0.01, 10]) {
        loc.s = s;
        m.update(loc, 0, 0, length);
        expect(m.at(0)).toBe(true);
        const x = m.px,
          y = m.py;
        expect(m.at(length)).toBe(true);
        expect(m.px).toBeCloseTo(x);
        expect(m.py).toBeCloseTo(y);
        expect(Math.abs(m.nearest(0) - m.here)).toBeLessThanOrEqual(10);
        expect(m.at(length / 2)).toBe(false);
        const ahead = (s + 20) % length;
        expect(m.nearest(ahead) - m.here).toBeCloseTo(20);
      }
    });
  }
});
