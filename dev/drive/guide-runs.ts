import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core/simulation';
import { CircuitDriver } from '../../src/core/competition/driver';
import { guideProfile } from '../../src/data/guide-profile';
import { CornerGuide } from '../../src/shared/circuit/guide';
import { LapClock } from '../../src/shared/circuit/timing';
import { circuitLayout, reverseRoute } from '../../src/shared/circuit/track';
import { STOCK_ASSISTS } from '../../src/shared/driver-settings';
import { readTrack } from '../legends/run';

// Run this same file in the reference tree and the candidate. Include
// steering and the actual trajectory so identical warning counts alone
// cannot hide a one-tick shift, changed driver, or changed physics.
const down = readTrack('haruna'),
  seed = 71;
const rows = [];
for (const track of [
  readTrack('gp'),
  readTrack('north'),
  readTrack('south'),
  down,
  reverseRoute(down),
]) {
  const start = track.closed ? track.points.length - 36 : 10;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    seed,
    drivingMode: 'Sport',
    presetId: 'ff_compact',
  });
  try {
    const state = sim.getSnapshot(),
      spec = sim.getPreset();
    const guide = new CornerGuide(
      track,
      true,
      guideProfile(spec, 'Sport', STOCK_ASSISTS),
      track.closed ? 'sport' : 'safe',
    );
    const clock = new LapClock(track, start),
      { loc } = clock;
    const cars = [{ spec, state, loc }];
    const driver = new CircuitDriver(track, seed, 1, undefined, spec);
    const path = createHash('sha256'),
      calls = createHash('sha256');
    const sample = new Float64Array(8),
      call = new Int32Array(5);
    let braking = 0,
      active = 0,
      transitions = 0;
    while (state.tick < 220000 && (track.closed ? clock.lap < 2 : !clock.finished)) {
      const raw = driver.drive(cars, 0);
      sample[0] = raw.steer;
      sample[1] = raw.throttle;
      sample[2] = raw.brake;
      sim.step(raw);
      clock.tick(state);
      sample[3] = state.position.x;
      sample[4] = state.position.y;
      sample[5] = state.position.z;
      sample[6] = loc.s;
      sample[7] = state.speedMs;
      path.update(sample);
      const before = guide.brake;
      guide.update(loc, state.speedMs);
      braking += Number(guide.brake);
      active += Number(!!guide.direction);
      transitions += Number(before !== guide.brake);
      call[0] = state.tick;
      call[1] = guide.direction;
      call[2] = guide.targetKmh;
      call[3] = guide.distance;
      call[4] = Number(guide.brake);
      calls.update(call);
      assert(
        !clock.fault && !clock.lastFault && !sim.getPoseRevision(),
        [track.id, track.direction, state.tick, clock.fault, clock.lastFault].join('/'),
      );
    }
    assert(clock.valid === 1 && braking > 0 && transitions > 1);
    rows.push({
      route: track.id,
      direction: track.direction,
      seed,
      ticks: state.tick,
      time: clock.last,
      splits: clock.lastSplits,
      active,
      braking,
      transitions,
      path: path.digest('hex'),
      advice: calls.digest('hex'),
    });
    console.error(track.id, track.direction, state.tick, clock.last, braking, transitions);
  } finally {
    sim.dispose();
  }
}
if (process.argv.includes('--check'))
  assert.deepEqual(rows, JSON.parse(readFileSync('docs/data/drive/53b/runs.json', 'utf8')));
console.log(JSON.stringify(rows, null, 2));
