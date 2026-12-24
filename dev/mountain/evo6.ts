import assert from 'node:assert/strict';
import { CircuitDriver } from '../../src/core/competition/driver';
import { TrackPosition } from '../../src/shared/circuit/track';
import { bench, gears } from './bench';
import { hairpin } from './hairpin';

await gears('evo6');
const straight = await bench('evo6');
try {
  straight.stage(0);
  let yaw = 0;
  for (let i = 0; i < 840; i++) {
    const { rear, front } = straight.drive(1);
    assert(Math.abs(rear - front) < 1e-6);
    const { wheels, yawRateRadS } = straight.v;
    assert.equal(wheels[2].driveTorqueNm, wheels[3].driveTorqueNm);
    yaw = Math.max(yaw, Math.abs(yawRateRadS));
  }
  assert(yaw < 0.01);
  console.log('straight max yaw', yaw);
} finally {
  straight.sim.dispose();
}

for (const sign of [-1, 1]) {
  const track = hairpin(sign);
  const ref = await bench('gc8', track);
  const samples: { steer: number; throttle: number; brake: number; s: number }[] = [];
  const driver = new CircuitDriver(track, 731);
  const loc = new TrackPosition(track, 110),
    exit = track.points[180]!.s;
  try {
    ref.stage(34, 110);
    const car = { loc, state: ref.v, spec: ref.p };
    while (samples.length < 1600) {
      loc.update(car.state.position);
      if (loc.s >= exit + 10) break;
      const { steer, throttle, brake } = driver.roll(car, 34 / 3.6);
      samples.push({ steer, throttle, brake, s: loc.s });
      ref.drive(throttle, steer, brake);
    }
    assert(loc.s >= exit + 10);
  } finally {
    ref.sim.dispose();
  }

  for (const metres of [8, 0]) {
    const start = samples.findIndex((x) => x.s >= exit - metres);
    assert(start > 0);
    for (const id of ['gc8', 'evo6'] as const) {
      const { stage, drive, sim, v } = await bench(id, track);
      try {
        stage(34, 110);
        const pos = new TrackPosition(track, 110);
        const follower = new CircuitDriver(track, 731);
        let peak = 0,
          yaw = 0,
          assist = 0,
          lateral = 0,
          correction = 0;
        for (let i = 0; i < 1800; i++) {
          const a = samples[i];
          const { rear, front } = drive(
            i >= start ? 0.85 : a!.throttle,
            a?.steer ?? 0,
            i >= start ? 0 : a!.brake,
          );
          const l = v.wheels[2].driveTorqueNm!,
            r = v.wheels[3].driveTorqueNm!;
          assert(Math.abs(front - rear) < 1e-6);
          assert(l >= 0.35 * rear - 1e-6 && r >= 0.35 * rear - 1e-6);
          pos.update(v.position);
          if (i >= start) {
            const target = follower.roll(
              { state: v, loc: pos, spec: sim.getPreset() },
              v.speedMs,
            ).steer;
            correction = Math.max(correction, Math.abs(target - (samples[i + 1]?.steer ?? 0)));
            if (Math.abs(peak) < Math.abs(r - l)) peak = r - l;
            if (Math.abs(yaw) < Math.abs(v.yawRateRadS)) yaw = v.yawRateRadS;
          }
          assist = Math.max(assist, Math.abs(v.countersteerRad));
          if (pos.s <= exit) lateral = pos.lateral;
          if (pos.s >= exit + 50) break;
        }
        console.log(
          id,
          sign,
          metres,
          peak.toFixed(2),
          yaw.toFixed(4),
          assist.toFixed(4),
          correction.toFixed(3),
          lateral.toFixed(3),
          pos.lateral.toFixed(3),
          v.speedKmh.toFixed(2),
        );
        assert(pos.s >= exit + 50 && Math.abs(yaw) > 0.03);
        if (id === 'gc8') assert.equal(peak, 0);
        else assert(Math.abs(peak) > 0.001);
      } finally {
        sim.dispose();
      }
    }
  }
}
