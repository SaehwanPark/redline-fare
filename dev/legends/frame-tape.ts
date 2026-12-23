import assert from 'node:assert/strict';
import { HeadlessSimulation } from '../../src/core';
import { legendPreset, type Legend } from '../../src/shared/circuit/legends';
import { circuitLayout } from '../../src/shared/circuit/track';
import { LapClock } from '../../src/shared/circuit/timing';
import { makeInput } from '../headless/scenarios';
import { LimitDriver } from './driver';
import { hash } from './inputs';
import { readTrack } from './run';

export const markers = [4720, 4824, 4887, 11812, 11905, 19107];
export const north = readTrack('north');

// The original model survey sampled the driver every physics tick. Do not
// quantize to the separate 60 Hz gamepad replay used by timed runs.
export async function frameTape(car: Legend) {
  const spec = legendPreset(car);
  const start = north.points.findIndex((p) => p.s >= north.length - 600);
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(north, start),
    presetId: spec.id,
    drivingMode: 'Sport',
    seed: 71,
  });
  sim.loadPreset(spec, true);
  try {
    const driver = new LimitDriver(north, spec, 731, 0.8);
    const clock = new LapClock(north, start);
    const v = sim.getSnapshot();
    const tape = new Float64Array(3 * 120000);
    const poses = new Float64Array(7 * 120000);
    const stops = markers.map((m) => {
      while (!clock.lap || clock.loc.s < m) {
        assert(v.tick < 120000 && !clock.fault && clock.lap < 2);
        const u = driver.drive(v, clock.loc);
        tape.set([u.throttle, u.brake, u.steer], 3 * v.tick);
        sim.step(u);
        clock.tick(v);
        const p = v.position,
          q = v.rotation;
        poses.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w], 7 * (v.tick - 1));
      }
      assert(!v.totalCollisions && !sim.getPoseRevision());
      return { tick: v.tick, s: clock.loc.s, speed: v.speedKmh };
    });
    const data = tape.slice(0, 3 * v.tick);
    return {
      stops,
      blank: makeInput(0, 0, 0, 0, false),
      input: hash(data),
      poses: hash(poses.slice(0, v.tick * 7)),
      data: Buffer.from(data.buffer).toString('base64'),
    };
  } finally {
    sim.dispose();
  }
}
