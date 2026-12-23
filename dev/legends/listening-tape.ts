import assert from 'node:assert/strict';
import { HeadlessSimulation } from '../../src/core';
import { legendPreset, type Legend } from '../../src/shared/circuit/legends';
import { circuitLayout } from '../../src/shared/circuit/track';
import { LapClock } from '../../src/shared/circuit/timing';
import { makeInput } from '../headless/scenarios';
import { LimitDriver } from './driver';
import { north } from './frame-tape';
import { hash } from './inputs';

// Use the playable approach to T13. The historical 21 s flat test remains
// separate. This tape contains controls and poses only, no audio content.
export async function listeningTape(car: Legend) {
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
    const clock = new LapClock(north, start),
      v = sim.getSnapshot();
    const coast = 6 * 120,
      brake = coast + 96;
    const inputs = new Float64Array(4 * 120 * 18),
      poses = new Float64Array(7 * 120 * 18);
    let rest = 0,
      peak = 0;
    while (!rest || v.tick < rest + 3 * 120) {
      assert(v.tick < 18 * 120);
      const u = driver.drive(v, clock.loc);
      if (v.tick >= coast) {
        u.throttle = 0;
        if (v.tick >= brake && !rest && v.speedMs < 0.25) rest = v.tick;
        u.brake = v.tick >= brake && !rest ? 0.96 : 0;
        u.handbrake = Number(!!rest);
      }
      inputs.set([u.throttle, u.brake, u.steer, u.handbrake], v.tick * 4);
      sim.step(u);
      clock.tick(v);
      const p = v.position,
        q = v.rotation;
      poses.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w], (v.tick - 1) * 7);
      peak = Math.max(peak, v.speedKmh);
    }
    assert(
      !v.totalCollisions && !clock.fault && !sim.getPoseRevision() && v.speedKmh < 1 && peak > 100,
    );
    const data = inputs.slice(0, 4 * v.tick);
    return {
      car,
      coast,
      brake,
      rest,
      peak,
      ticks: v.tick,
      input: hash(data),
      poses: hash(poses.slice(0, v.tick * 7)),
      blank: makeInput(0, 0, 0, 0, false),
      data: Buffer.from(data.buffer).toString('base64'),
    };
  } finally {
    sim.dispose();
  }
}
