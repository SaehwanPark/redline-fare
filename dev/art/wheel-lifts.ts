// Isolate the non-grounded wheel samples from the long-run survey.
// The same 120 Hz inputs must reproduce the recorded sectors and lap.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { HeadlessSimulation } from '../../src/core/simulation';
import { LapClock } from '../../src/shared/circuit/timing';
import { circuitLayout, parseTrack } from '../../src/shared/circuit/track';
import { VEHICLE_PRESETS, type DrivingMode, type VehicleId } from '../../src/shared/presets';
import { applyUpgradeLoadout } from '../../src/shared/upgrades';
import { Driver } from '../circuit/driver';

type Lift = {
  id: string;
  mode: DrivingMode;
  car: VehicleId;
  tuned: boolean;
  best: { time: number; splits: number[] };
  off: number;
  ticks: number;
};

const { seed, runs }: { seed: number; runs: Lift[] } = JSON.parse(
  gunzipSync(readFileSync('docs/metrics/1.27.0-wheel-stress.json.gz')).toString(),
);
if (process.argv[2]) {
  const current = JSON.parse(gunzipSync(readFileSync(process.argv[2])).toString());
  assert.equal(current.revision, '298b6f05abce9515a2ca8025327fde7881c6d733');
  assert.deepEqual({ seed: current.seed, runs: current.runs }, { seed, runs });
}
const lifts = runs.filter((r) => r.off);
const observed: [string, VehicleId, DrivingMode, number, number][] = [];
assert.equal(seed, 71);
assert.equal(runs.length, 144);
assert.equal(lifts.length, 2);
for (const { id, car, mode, tuned, ticks, best, off } of lifts) {
  assert(tuned && off === 1);
  const track = parseTrack(JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')), id);
  const start = track.points.length - 36;
  const spec = applyUpgradeLoadout(VEHICLE_PRESETS[car], {
    brakes: 2,
    tires: 2,
    suspension: 2,
    turbo: 2,
  }).preset;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    presetId: car,
    drivingMode: mode,
    seed,
  });
  try {
    sim.loadPreset(spec, true);
    const clock = new LapClock(track, start);
    const driver = new Driver(track, spec, seed);
    driver.input.isDigitalSteer = false;
    const v = sim.getSnapshot();
    const previous = [0, 0, 0, 0];
    let wheel = -1,
      tick = -1;
    for (let i = 0; i < ticks; i++) {
      sim.step(driver.drive(v, clock.loc));
      clock.tick(v);
      assert(!clock.fault && !v.totalCollisions);
      for (let w = 0; w < 4; w++) {
        const sample = v.wheels[w]!;
        if (!sample.grounded) {
          assert.equal(wheel, -1);
          wheel = w;
          tick = v.tick;
          console.log(
            id,
            car,
            mode,
            'tick',
            tick,
            'm',
            clock.loc.s,
            'wheel',
            w,
            'previous',
            previous[w],
            'load',
            sample.normalLoadN,
          );
          assert(previous[w]! > 0);
          assert.equal(sample.normalLoadN, 0);
        } else if (w === wheel && v.tick === tick + 1) {
          console.log('recovered', v.tick, 'load', sample.normalLoadN);
          assert(sample.normalLoadN > 0);
        }
        previous[w] = sample.normalLoadN;
      }
    }
    observed.push([id, car, mode, tick, wheel]);
    assert.equal(v.tick, ticks);
    assert(wheel >= 0 && tick > 1 && tick < ticks);
    assert(clock.valid && clock.best);
    assert.deepEqual({ time: clock.best.time, splits: clock.best.splits }, best);
  } finally {
    sim.dispose();
  }
}
assert.deepEqual(observed, [
  ['north', 'fr_grand', 'Comfort', 58426, 1],
  ['south', 'fr_coupe', 'Sport', 12961, 3],
]);
