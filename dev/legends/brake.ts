import assert from 'node:assert/strict';
import { HeadlessSimulation } from '../../src/core/simulation';
import { legendPreset } from '../../src/shared/circuit/legends';
import { circuitLayout } from '../../src/shared/circuit/track';
import { aerodynamicLoads, TrackDynamics } from '../../src/physics/track-dynamics';
import { makeInput } from '../headless/scenarios';
import { straight } from './straight';

const p = legendPreset('idr'),
  track = p.track!,
  electric = track.electric!;
const d = new TrackDynamics(track);
function loads(pedal: number, brake: number) {
  for (let i = 0; i < 102; i++) d.electric!.begin(60, pedal, brake, 0, 13369, 1 / 120);
  aerodynamicLoads(track, p.dragAreaCdA, 60 ** 2, d);
  return { angle: d.electric!.wingRad, drag: d.dragN, front: d.frontDownN, rear: d.rearDownN };
}
const closed = loads(0, 0),
  open = loads(1, 0),
  braking = loads(1, 1);
assert.deepEqual(braking, closed);
for (const key of ['drag', 'front', 'rear'] as const)
  assert(Math.abs(open[key] / closed[key] - 0.8) < 1e-12);

async function stop(initialKWh: number) {
  const sim = await HeadlessSimulation.create({
    presetId: p.id,
    layout: circuitLayout(straight(), 10),
    seed: 731,
    drivingMode: 'Sport',
  });
  try {
    sim.loadPreset(p, true);
    const v = sim.getSnapshot(),
      u = makeInput(1, 0, 0, 0, false);
    const start = v.track!.electric!;
    assert(
      start.energyKWh === electric.initialKWh && start.opening === 0 && start.deliveredKWh === 0,
    );
    for (let i = 0; i < 3000 && v.speedKmh < 200; i++) sim.step(u);
    assert(v.speedKmh >= 200);
    const speed = v.speedKmh,
      z = v.position.z;
    // Isolate charge state on the straight fixture, preserving pose and speed.
    sim.loadPreset({ ...p, track: { ...track, electric: { ...electric, initialKWh } } }, false);
    assert(v.speedKmh === speed && v.position.z === z);
    u.throttle = 0;
    u.brake = 0.88;
    let service = 0,
      regen = 0,
      friction = 0,
      peak = 0;
    const curve: number[] = [];
    for (let i = 0; i < 1200 && v.speedKmh > 5; i++) {
      sim.step(u);
      const e = v.track!.electric!;
      curve.push(e.serviceN, v.speedKmh, v.position.z);
      assert(e.energyKWh >= 0 && e.energyKWh <= e.capacityKWh);
      assert(Math.abs(e.serviceN - e.regenN - e.frictionN) < 1e-8);
      service += e.serviceN / 120;
      regen += e.regenN / 120;
      friction += e.frictionN / 120;
      peak = Math.max(peak, e.regenKW);
    }
    assert(v.speedKmh <= 5 && !v.totalCollisions && service > 0);
    const result = {
      speed,
      ticks: curve.length / 3,
      distance: z - v.position.z,
      service,
      regen,
      friction,
      peak,
      initialKWh,
      end: v.track!.electric!.energyKWh,
    };
    sim.loadPreset(p, true);
    sim.step(makeInput(0, 0, 0, 0, false));
    sim.reset();
    const reset = v.track!.electric!;
    assert(
      reset.energyKWh === electric.initialKWh &&
        !reset.opening &&
        !reset.deliveredKWh &&
        !reset.recoveredKWh &&
        !reset.lossesKWh,
    );
    return { curve, result };
  } finally {
    sim.dispose();
  }
}

const full = await stop(electric.capacityKWh),
  near = await stop(electric.capacityKWh - 0.001),
  half = await stop(electric.capacityKWh / 2);
assert.deepEqual(full.curve, near.curve);
assert.deepEqual(full.curve, half.curve);
assert(full.result.regen === 0 && near.result.regen > 0 && half.result.regen > near.result.regen);
console.log(
  JSON.stringify(
    { closed, open, braking, brake: [full.result, near.result, half.result], equal: true },
    null,
    2,
  ),
);
