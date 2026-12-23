import assert from 'node:assert/strict';
import { HeadlessSimulation } from '../../src/core/simulation';
import { legendPreset, type Legend } from '../../src/shared/circuit/legends';
import { circuitLayout, TrackPosition } from '../../src/shared/circuit/track';
import { aerodynamicLoads, TrackDynamics } from '../../src/physics/track-dynamics';
import { straight } from './straight';
import { LimitDriver } from './driver';
import { clamp } from '../../src/shared/math';

async function measure(model: Legend) {
  const p = legendPreset(model);
  assert(p.track);
  const turbo = model === 'gt2',
    d = new TrackDynamics(p.track);
  aerodynamicLoads(p.track, p.dragAreaCdA, ((turbo ? 200 : 285) / 3.6) ** 2, d);
  const front = d.frontDownN / 9.81,
    rear = d.rearDownN / 9.81;
  if (turbo) assert(Math.abs(front - 70) < 3.5 && Math.abs(rear - 200) < 10);
  else assert(front + rear > 1000);
  const track = straight(),
    sim = await HeadlessSimulation.create({
      layout: circuitLayout(track, 10),
      presetId: p.id,
      drivingMode: 'Sport',
      seed: 731,
    });
  const controller = new LimitDriver(track, p, 731, 1.04);
  const v = sim.getSnapshot(),
    loc = new TrackPosition(track, 10);
  sim.loadPreset(p, true);
  let start = 0,
    brake = 0,
    accel = 0,
    stop = 0,
    min = Infinity,
    entry = 0;
  for (let i = 0; i < 18000; i++) {
    const u = controller.drive(v, loc);
    if (!start && v.speedKmh >= 100) start = i;
    if (!brake && v.speedKmh >= 200) {
      accel = (i - start) / 120;
      brake = loc.s;
    }
    if (brake && !stop && v.speedKmh <= 5) stop = loc.s - brake;
    if (!stop) {
      u.steer = 0;
      u.throttle = +!brake;
      u.brake = +!!brake;
    } else if (loc.s < 3700) {
      u.throttle = clamp((200 - v.speedKmh) * 0.2 + 0.22, 0, 1);
      u.brake = clamp((v.speedKmh - 200) * 0.2, 0, 1);
    } else if (!entry) entry = v.speedKmh;
    sim.step(u);
    loc.update(v.position);
    if (loc.s > 4000) min = Math.min(min, v.speedKmh);
    if (loc.s > 4370) break;
  }
  assert(brake && stop && loc.s > 4370 && !v.totalCollisions && Math.abs(entry - 200) < 1);
  sim.dispose();
  return { model, front, rear, accel, stop, entry, min };
}
const a = await measure('gt2'),
  b = await measure('gt3');
console.log(JSON.stringify([a, b]));
