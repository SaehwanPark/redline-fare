import assert from 'node:assert/strict';
import type { Legend } from '../../src/shared/circuit/legends';
import type { listen } from './listening-observer';
import type { listeningTape } from './listening-tape';
import { DRIVE_VOICES } from '../../src/audio/drive-sound';
import { TRAFFIC_VOICES } from '../../src/audio/traffic-sound';
import { CUE_VOICES } from '../../src/audio/cues';

type Report = Awaited<ReturnType<ReturnType<typeof listen>['result']>>;
type Row = Report['rows'][number];
type Tape = Awaited<ReturnType<typeof listeningTape>>;

function checkRates(car: Legend, r: Row) {
  const order = Math.max(28, (r.rpm * (r.cylinders === 0 ? 4 : r.cylinders)) / 120);
  const bands = car === 'evo' ? [92, 184] : car === 'one' ? [144, 240] : [32, 88, 156, 224];
  const axle = Math.max(0.025, Math.min(8, r.motor / 6300));
  const expected =
    car === 'idr'
      ? [Math.min(3.5, axle), Math.min(3.5, axle), Math.min(3.5, axle)]
      : [
          ...(bands.length === 2
            ? [axle, car === 'evo' ? 0.52 + 1.88 * r.boost : 0.42 + 1.63 * r.boost]
            : []),
          ...bands.map((hz) => Math.max(0.31, Math.min(3.4, order / hz))),
        ];
  assert.equal(r.rateTick, r.tick);
  for (const [i, value] of expected.entries())
    assert(Math.abs(r.rates[i]! - value) < 1e-6, JSON.stringify({ car, expected, r }));
}

export function soundSummary(
  t: Pick<Tape, 'car' | 'coast' | 'brake' | 'rest' | 'ticks'>,
  { size, rate, rows }: Pick<Report, 'size' | 'rate' | 'rows'>,
) {
  assert.equal(rows.at(-1)?.tick, t.ticks);
  assert.equal(size, 8192);
  assert(rate > 0);
  for (const [i, r] of rows.entries()) {
    assert(!i || (r.tick >= rows[i - 1]!.tick && r.at >= rows[i - 1]!.at));
    assert.equal(r.levels.length, 2);
    assert(r.levels.every((v) => v.rms >= 0 && v.rms <= v.peak && v.peak < 1));
  }
  const level = (r: Row) => Math.min(...r.levels.map((v) => v.rms));
  const stats = (frames: Row[]) => {
    assert(frames.length > 5);
    return {
      frames: frames.length,
      low: Math.min(...frames.map(level)),
      high: Math.max(...frames.flatMap((r) => r.levels.map((v) => v.rms))),
      speed: Math.max(...frames.map((r) => r.speed)),
      rpm: Math.max(...frames.map((r) => r.rpm)),
      motor: Math.max(...frames.map((r) => r.motor)),
      regen: Math.max(...frames.map((r) => r.regen)),
    };
  };
  const paused = rows.filter((r) => r.paused);
  assert(paused.length > 10);
  const stop = paused[0]!,
    end = paused.at(-1)!;
  assert.equal(stop.tick, end.tick);
  assert(stop.speed > 10 && end.at - stop.at > 0.4);
  const live = rows.filter((r) => !r.paused && (r.at < stop.at || r.at > end.at + 0.22));
  const quiet = paused.filter((r) => r.at > stop.at + 0.32);
  const gap = Math.max(...rows.slice(1).map((r, i) => (r.at - rows[i]!.at) * rate));
  assert(gap <= size, 'Incomplete audio window ' + gap);
  const peak = Math.max(...rows.flatMap((r) => r.levels.map((v) => v.peak)));
  assert(peak > 0 && peak < 1);
  for (const r of rows) {
    assert.equal(r.sources, DRIVE_VOICES + TRAFFIC_VOICES);
    assert.equal(r.tones, CUE_VOICES);
  }
  for (const r of live) checkRates(t.car, r);
  const missing = live.filter((r) => r.speed > 10 && level(r) < 1e-5).length;
  const pause = stats(quiet),
    idle = stats(live.filter((r) => r.tick > t.rest + 240));
  assert.equal(missing, 0);
  assert(live.some((r) => r.at > end.at && r.speed > 10));
  assert(live.some((r) => r.speed > 100));
  assert(pause.high < 1e-5 && idle.speed < 1);
  assert(t.car === 'idr' ? idle.high < 1e-5 : idle.low > 1e-5);
  return {
    rate,
    size,
    gap,
    peak,
    missing,
    frames: rows.length,
    matched: live.length,
    sources: stop.sources,
    tones: stop.tones,
    pausedAt: stop.tick,
    pull: stats(live.filter((r) => r.tick < t.coast && r.speed > 10)),
    coast: stats(live.filter((r) => r.tick >= t.coast && r.tick < t.brake)),
    braking: stats(live.filter((r) => r.tick >= t.brake && r.speed > 10)),
    pause,
    idle,
  };
}
