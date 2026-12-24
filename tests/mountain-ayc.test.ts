import { expect, it } from 'vitest';
import { vectorRear, type DrivetrainOutput } from '../src/physics/drivetrain';
import { mountainPreset } from '../src/shared/mountain-cars';
import { bench } from '../dev/mountain/bench';

it('conserves torque, corrects excess yaw and leaves the front axle untouched', () => {
  for (const sign of [1, -1])
    for (const torque of [1, 120, 1024, 4200])
      for (const speed of [0, 4, 4.01, 10, 30]) {
        for (const yaw of [0, 2]) {
          const out: DrivetrainOutput = {
            frontLeftTorqueNm: torque,
            frontRightTorqueNm: torque,
            rearLeftTorqueNm: torque,
            rearRightTorqueNm: torque,
            shiftedFrom: 2,
            shiftedTo: 2,
            engineBrakeRearExtraN: 0,
            tcsActive: false,
          };
          vectorRear(out, speed, 0, sign * yaw, 2.51);
          expect(out.rearLeftTorqueNm).toBe(torque);
          vectorRear(out, speed, sign * 0.12, sign * yaw, 2.51);
          const { rearLeftTorqueNm: l, rearRightTorqueNm: r } = out;
          expect(l + r).toBeCloseTo(2 * torque, 7);
          expect(Math.abs(r - l)).toBeLessThanOrEqual(0.6 * torque + 1e-7);
          expect(out.frontLeftTorqueNm).toBe(torque);
          expect(out.frontRightTorqueNm).toBe(torque);
          if (speed > 4) expect(Math.sign(r - l)).toBe(sign * (yaw ? -1 : 1));
          else expect(r).toBe(l);
        }
      }
});
it('restages both engines without carrying over a rear differential or sound profile', async () => {
  const { sim, v, stage, drive } = await bench('evo6');
  try {
    for (const id of ['evo6', 'gc8', 'evo6'] as const) {
      sim.loadPreset(mountainPreset(id), true);
      stage(32);
      let delta = 0;
      for (let i = 0; i < 75; i++) {
        drive(0.42, 0.28);
        delta = Math.max(delta, Math.abs(v.wheels[2].driveTorqueNm! - v.wheels[3].driveTorqueNm!));
      }
      expect(v.mountain?.engine).toBe(id === 'gc8' ? 'boxer4' : 'inline4');
      expect(delta > 0).toBe(id === 'evo6');
    }
  } finally {
    sim.dispose();
  }
});
