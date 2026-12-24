import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { HeadlessSimulation } from '../../src/core';
import { CircuitDriver } from '../../src/core/competition/driver';
import {
  circuitLayout,
  parseTrack,
  reverseRoute,
  type Track,
} from '../../src/shared/circuit/track';
import { LapClock } from '../../src/shared/circuit/timing';
import { GhostRecorder } from '../../src/shared/circuit/ghost';
import { slope } from './slope';

async function run(track: Track) {
  const start = 10,
    seed = 41001;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    presetId: 'ff_compact',
    drivingMode: 'Sport',
    seed,
  });
  try {
    const clock = new LapClock(track, start);
    const recorder = new GhostRecorder();
    const driver = new CircuitDriver(track, seed);
    const state = sim.getSnapshot();
    const cars = [{ spec: sim.getPreset(), state, loc: clock.loc }];
    let ghosts = 0;
    for (let i = 0; i < 120 * 1200; i++) {
      const input = driver.drive(cars, 0);
      if (clock.finished) {
        input.throttle = 0;
        input.brake = 1;
      }
      sim.step(input);
      clock.tick(state);
      if (recorder.tick(state, clock)) ghosts++;
      assert(
        !state.totalCollisions &&
          !clock.fault &&
          !sim.getPoseRevision() &&
          Number.isFinite(clock.loc.s),
        [track.direction, state.tick, clock.loc.s, clock.fault].join('/'),
      );
      if (clock.finished && state.speedMs < 0.4) break;
    }
    assert.equal(clock.valid, 1);
    assert.equal(ghosts, 1);
    assert(
      state.speedMs < 0.4 && clock.loc.s > track.length && clock.loc.s < track.points.at(-1)!.s,
    );
    console.log(track.direction, clock.lastTick, clock.last, clock.loc.s - track.length);
    sim.reset(seed);
    const origin = track.points[start]!;
    assert(
      Math.hypot(state.position.x - origin.x, state.position.z - origin.z) < 1 &&
        state.speedMs < 0.1,
    );
  } finally {
    sim.dispose();
  }
}
const track = process.argv.includes('--haruna')
  ? parseTrack(JSON.parse(readFileSync('public/circuits/haruna.json', 'utf8')), 'haruna')
  : slope();
await run(track);
await run(reverseRoute(track));
