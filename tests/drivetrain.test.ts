import { describe, expect, it } from 'vitest';
import {
  createDrivetrainState,
  evaluateTorqueCurve,
  stepDrivetrain,
  type DrivetrainOutput,
} from '../src/physics/drivetrain';
import { DRIVING_MODES, VEHICLE_PRESETS } from '../src/shared/presets';

function makeOut(): DrivetrainOutput {
  return {
    frontLeftTorqueNm: 0,
    frontRightTorqueNm: 0,
    rearLeftTorqueNm: 0,
    rearRightTorqueNm: 0,
    engineBrakeRearExtraN: 0,
    tcsActive: false,
    shiftedFrom: 1,
    shiftedTo: 1,
  };
}

describe('drivetrain contracts', () => {
  it('routes torque strictly according to FF/FR/AWD/RR layout', () => {
    const dt = 1 / 120;
    const cases = [
      { id: 'ff_compact', front: true, rear: false },
      { id: 'fr_coupe', front: false, rear: true },
      { id: 'awd_hatch', front: true, rear: true },
      { id: 'rr_classic', front: false, rear: true },
    ] as const;

    for (const c of cases) {
      const config = VEHICLE_PRESETS[c.id].drivetrain;
      const state = createDrivetrainState(config);
      const out = makeOut();
      stepDrivetrain(state, config, DRIVING_MODES.Comfort, 1, 0, 12, 0.33, 0.05, 0, dt, out);
      const frontSum = out.frontLeftTorqueNm + out.frontRightTorqueNm;
      const rearSum = out.rearLeftTorqueNm + out.rearRightTorqueNm;
      expect(frontSum > 0).toBe(c.front);
      expect(rearSum > 0).toBe(c.rear);
    }
  });

  it('tapers torque near redline and limits slip more strongly in Comfort than Drift', () => {
    const config = VEHICLE_PRESETS.fr_coupe.drivetrain;
    expect(evaluateTorqueCurve(config.redlineRpm * 0.65, config)).toBeGreaterThan(
      evaluateTorqueCurve(config.maxRpm, config),
    );

    const comfortOut = makeOut();
    const driftOut = makeOut();
    const s1 = createDrivetrainState(config);
    const s2 = createDrivetrainState(config);
    for (let i = 0; i < 20; i += 1) {
      stepDrivetrain(
        s1,
        config,
        DRIVING_MODES.Comfort,
        1,
        0,
        15,
        0.33,
        0.45,
        0,
        1 / 120,
        comfortOut,
      );
      stepDrivetrain(s2, config, DRIVING_MODES.Drift, 1, 0, 15, 0.33, 0.45, 0, 1 / 120, driftOut);
    }

    expect(comfortOut.tcsActive).toBe(true);
    expect(comfortOut.rearLeftTorqueNm).toBeLessThan(driftOut.rearLeftTorqueNm);
  });

  it('gives RR stronger lift-off engine braking bias than FF at speed', () => {
    const dt = 1 / 120;
    const ffOut = makeOut();
    const rrOut = makeOut();
    const ffConfig = VEHICLE_PRESETS.ff_compact.drivetrain;
    const rrConfig = VEHICLE_PRESETS.rr_classic.drivetrain;
    stepDrivetrain(
      createDrivetrainState(ffConfig),
      ffConfig,
      DRIVING_MODES.Sport,
      0,
      0,
      25,
      0.32,
      0,
      0,
      dt,
      ffOut,
    );
    stepDrivetrain(
      createDrivetrainState(rrConfig),
      rrConfig,
      DRIVING_MODES.Sport,
      0,
      0,
      25,
      0.33,
      0,
      0,
      dt,
      rrOut,
    );
    expect(rrOut.engineBrakeRearExtraN).toBeGreaterThan(ffOut.engineBrakeRearExtraN);
  });

  it('shifts into reverse when braking from standstill', () => {
    const config = VEHICLE_PRESETS.ff_compact.drivetrain;
    const state = createDrivetrainState(config);
    const out = makeOut();
    stepDrivetrain(state, config, DRIVING_MODES.Comfort, 0, 0.8, 0.0, 0.32, 0, 0, 1 / 120, out);
    expect(state.gear).toBe(-1);
    expect(out.shiftedTo).toBe(-1);
    expect(out.frontLeftTorqueNm).toBeLessThan(0);
  });
});
