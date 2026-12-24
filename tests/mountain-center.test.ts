import { expect, it } from 'vitest';
import {
  createDrivetrainState,
  stepDrivetrain,
  type DrivetrainOutput,
} from '../src/physics/drivetrain';
import { DRIVING_MODES } from '../src/shared/presets';
import { mountainPreset } from '../src/shared/mountain-cars';
import { FIXED_DT } from '../src/shared/types';

it('transfers rear torque progressively, then disengages after lift without increasing the supply', () => {
  const preset = mountainPreset('r32'),
    d = preset.drivetrain,
    state = createDrivetrainState(d);
  const out: DrivetrainOutput = {
    frontLeftTorqueNm: 0,
    frontRightTorqueNm: 0,
    rearLeftTorqueNm: 0,
    rearRightTorqueNm: 0,
    shiftedTo: 1,
    shiftedFrom: 1,
    engineBrakeRearExtraN: 0,
    tcsActive: false,
  };
  const base = { ...d, activeCenter: false },
    rear = createDrivetrainState(base);
  const compare = { ...out };
  let prev = 0;
  for (let i = 0; i < 180; i++) {
    const gas = i < 80 ? 1 : 0;
    stepDrivetrain(
      state,
      d,
      DRIVING_MODES.Sport,
      gas,
      0,
      10,
      preset.wheelRadiusM,
      0.1,
      0,
      FIXED_DT,
      out,
      0.5,
    );
    stepDrivetrain(
      rear,
      base,
      DRIVING_MODES.Sport,
      gas,
      0,
      10,
      preset.wheelRadiusM,
      0.1,
      0,
      FIXED_DT,
      compare,
      0.5,
    );
    expect(Math.abs(state.frontShare - prev)).toBeLessThanOrEqual(0.02);
    expect(out.frontLeftTorqueNm + out.rearLeftTorqueNm).toBeCloseTo(compare.rearLeftTorqueNm, 7);
    expect(state.frontShare).toBeLessThanOrEqual(0.5);
    expect(state.frontShare).toBeGreaterThanOrEqual(0);
    if (i === 79) expect(state.frontShare).toBe(0.5);
    prev = state.frontShare;
  }
  expect(prev).toBe(0);
  expect(createDrivetrainState(d).frontShare).toBe(0);
});
