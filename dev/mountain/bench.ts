import assert from 'node:assert/strict';
import { straight } from '../legends/straight';
import { mountainSimulation } from '../../src/mountain-simulation';
import type { MountainCar } from '../../src/shared/mountain-cars';
import { evaluateTorqueCurve, gearRatioFor } from '../../src/physics/drivetrain';
import { makeInput } from '../headless/scenarios';

export async function bench(id: MountainCar, track = straight(), wide = true) {
  if (wide) for (const p of track.points) p.left = p.right = 12;
  const sim = await mountainSimulation(track, 350, id, 731);
  const p = sim.getPreset(),
    v = sim.getSnapshot(),
    d = p.drivetrain;
  const field = sim.createCircuitField([{ preset: p, mode: 'Sport' }]);
  const input = makeInput(0, 0, 0, 0, false);
  const stage = (kmh: number, station = 350, lateral = 0) =>
    field.stage(0, station, lateral, kmh / 3.6);
  function drive(gas: number, steer = 0, brake = 0) {
    input.throttle = gas;
    input.steer = steer;
    input.brake = brake;
    sim.step(input);
    if (
      !Number.isFinite(v.yawRateRadS + v.engineRpm + v.speedKmh) ||
      v.totalCollisions ||
      v.penalty
    )
      throw Error([id, v.tick, v.speedKmh, v.totalCollisions, v.penalty].join('/'));
    assert(v.gear >= -1 && v.gear <= d.gearRatios.length && v.engineRpm <= d.maxRpm + 1);
    const [a, b, c, e] = v.wheels;
    const front = a.driveTorqueNm! + b.driveTorqueNm!,
      rear = c.driveTorqueNm! + e.driveTorqueNm!;
    const total = front + rear;
    const limit =
      d.peakTorqueNm *
      evaluateTorqueCurve(v.engineRpm, d) *
      gearRatioFor(v.gear, d) *
      d.finalDriveRatio *
      d.drivetrainEfficiency;
    if (v.gear > 0) assert(total >= -1e-6 && total <= limit + 1e-6);
    if (p.mountain?.driven === 'rear') assert.equal(front, 0);
    if (total > 1 && p.mountain?.id === 'gc8')
      assert(
        Math.abs(front / total - 0.5) < 1e-6,
        [v.tick, v.groundedWheels, front, rear, v.position.x, v.position.z].join('/'),
      );
    return { front, rear, total, limit };
  }
  return { sim, p, v, d, stage, drive, track };
}

export async function gears(id: MountainCar) {
  const { sim, v, d, p, stage, drive } = await bench(id);
  try {
    stage(0);
    const seen = new Set<number>();
    let recorded = false;
    for (let i = 0; i < 6000; i++) {
      drive(recorded ? 1 : Math.max(0.02, Math.min(1, (100 - v.speedKmh) * 0.25 + 0.11)));
      seen.add(v.gear);
      if (!recorded && i > 1450) {
        const coupled =
          (v.forwardSpeedMs * gearRatioFor(v.gear, d) * d.finalDriveRatio * 30) /
          (Math.PI * p.wheelRadiusM);
        console.log(
          id,
          '100 km/h',
          v.speedKmh.toFixed(2),
          v.gear,
          v.engineRpm.toFixed(1),
          coupled.toFixed(1),
        );
        assert(Math.abs(v.speedKmh - 100) < 2 && Math.abs(v.engineRpm / coupled - 1) < 0.02);
        recorded = true;
      }
      if (recorded && v.gear === 5) break;
    }
    assert.deepEqual([...seen], [1, 2, 3, 4, 5]);
  } finally {
    sim.dispose();
  }
}
