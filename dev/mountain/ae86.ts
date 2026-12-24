import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CircuitDriver } from '../../src/core/competition/driver';
import { parseTrack, reverseRoute, TrackPosition } from '../../src/shared/circuit/track';
import { bench, gears } from './bench';
import { hairpin } from './hairpin';

await gears('ae86');
for (const id of ['ae86', 'r32'] as const) {
  const { stage, drive, sim, v, p, track } = await bench(id, hairpin(1));
  const driver = new CircuitDriver(track, 731);
  try {
    for (const mode of ['coast', 'brake', 'power']) {
      stage(36, 110);
      const loc = new TrackPosition(track, 110),
        car = { spec: p, state: v, loc };
      const end = track.points[180]!.s;
      let entry = 0,
        min = Infinity,
        slip = 0,
        start = 0;
      for (let i = 0; i < 2500; i++) {
        loc.update(v.position);
        if (loc.s >= end) break;
        const steer = driver.roll(car, 10).steer;
        if (loc.s >= track.points[120]!.s && !entry) {
          entry = v.speedKmh;
          start = i;
        }
        drive(
          mode === 'power' && loc.s >= end - 15 ? 0.55 : 0,
          steer,
          mode === 'brake' && entry && i - start < 60 ? 0.19 : 0,
        );
        if (entry) {
          min = Math.min(min, v.speedKmh);
          slip = Math.max(slip, Math.abs(v.wheels[2].slipRatio), Math.abs(v.wheels[3].slipRatio));
        }
      }
      const elapsed = (v.tick - start) / 120;
      console.log(
        id,
        mode,
        entry.toFixed(2),
        min.toFixed(2),
        (min / entry).toFixed(3),
        slip.toFixed(4),
        elapsed.toFixed(3),
        v.speedKmh.toFixed(2),
      );
      assert(entry > 0 && min > 0 && loc.s >= end && Number.isFinite(slip));
    }
  } finally {
    sim.dispose();
  }
}
const down = parseTrack(JSON.parse(readFileSync('public/circuits/haruna.json', 'utf8')), 'haruna');
for (const uphill of [true, false]) {
  const track = uphill ? reverseRoute(down) : down;
  const station = uphill ? track.points.length - 1 - 629 : 595;
  const { sim, v, p, drive, stage } = await bench('ae86', track, false);
  const loc = new TrackPosition(track, station),
    driver = new CircuitDriver(track, 731);
  try {
    stage(uphill ? 0 : 55, station);
    let previous = 0,
      last = 1,
      shift = -Infinity;
    const gears = [last];
    let min = Infinity;
    for (let i = 0; i < (uphill ? 630 : 420); i++) {
      loc.update(v.position);
      const steer = driver.roll({ loc, state: v, spec: p }, v.speedMs).steer;
      drive(uphill ? 0.85 : i < 90 ? 0.72 : 0, steer);
      min = Math.min(min, v.forwardSpeedMs);
      assert(
        v.gear > 0 && v.forwardSpeedMs >= -0.01,
        [uphill, i, v.forwardSpeedMs, v.gear].join('/'),
      );
      if (v.gear !== last) {
        assert(v.gear !== previous || i - shift >= 120);
        previous = last;
        last = v.gear;
        shift = i;
        gears.push(last);
      }
    }
    console.log(
      uphill ? 'restart' : 'lift',
      track.points[station]!.grade.toFixed(3),
      gears,
      min.toFixed(4),
      v.speedKmh.toFixed(2),
    );
    assert(v.speedKmh > 30);
  } finally {
    sim.dispose();
  }
}
