import { describe, expect, it } from 'vitest';
import {
  applyMouseSteerCurve,
  computeMaxSteerAngleRad,
  createInputAssistState,
  stepInputAssist,
} from '../src/physics/input-assist';
import { radToDeg } from '../src/shared/math';
import { DRIVING_MODES, VEHICLE_PRESETS } from '../src/shared/presets';
import type { ProcessedInputFrame, RawInputFrame } from '../src/shared/types';

function makeRaw(overrides: Partial<RawInputFrame> = {}): RawInputFrame {
  return {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: 0,
    mouseSteerNorm: 0,
    freelookYaw: 0,
    freelookPitch: 0,
    isDigitalSteer: true,
    gearShiftRequest: 0,
    ...overrides,
  };
}

function makeProcessed(): ProcessedInputFrame {
  return {
    throttle: 0,
    brake: 0,
    steerAngleRad: 0,
    steerNorm: 0,
    handbrake: 0,
    absActive: false,
    tcsActive: false,
    countersteerRad: 0,
    freelookYaw: 0,
    freelookPitch: 0,
  };
}

describe('input-assist contracts', () => {
  const assist = VEHICLE_PRESETS.fr_coupe.assist;

  it('reduces max steering angle monotonically from low speed (~35 deg) to highway speed (~6.5 deg)', () => {
    const lowDeg = radToDeg(computeMaxSteerAngleRad(0, assist));
    const midDeg = radToDeg(computeMaxSteerAngleRad(18, assist));
    const highDeg = radToDeg(computeMaxSteerAngleRad(45, assist));

    expect(lowDeg).toBeCloseTo(assist.lowSpeedMaxSteerDeg, 2);
    expect(midDeg).toBeLessThan(lowDeg);
    expect(midDeg).toBeGreaterThan(highDeg);
    expect(highDeg).toBeCloseTo(assist.highSpeedMaxSteerDeg, 2);
  });

  it('applies symmetric nonlinear ETS2 curve with fine precision near center', () => {
    const small = applyMouseSteerCurve(0.25, 1.0, 1.8);
    const negSmall = applyMouseSteerCurve(-0.25, 1.0, 1.8);
    expect(small).toBeLessThan(0.25);
    expect(negSmall).toBeCloseTo(-small, 6);
    expect(applyMouseSteerCurve(1.5, 1.0, 1.8)).toBe(1);
  });

  it('countersteers opposite lateral slide velocity and clamps wheel lock with ABS', () => {
    const state = createInputAssistState();
    const out = makeProcessed();
    // Positive lateralSpeedMs means velocity points right of nose -> countersteer right (< 0)
    stepInputAssist(
      state,
      makeRaw({ brake: 1.0, steer: 0 }),
      assist,
      DRIVING_MODES.Comfort,
      24,
      5.5,
      Math.atan2(5.5, 24),
      0.55,
      1 / 120,
      out,
    );
    expect(out.countersteerRad).toBeLessThan(0);
    expect(out.absActive).toBe(true);
    expect(out.brake).toBeLessThan(1.0);
  });
});

it('changes keyboard rate without changing full lock or analog response', () => {
  const sample = (keyboardResponse: number, ticks: number, isDigitalSteer = true) => {
    const state = createInputAssistState();
    const frame = makeRaw({ steer: 1, keyboardResponse, isDigitalSteer });
    const result = makeProcessed();
    for (let i = 0; i < ticks; i++)
      stepInputAssist(
        state,
        frame,
        VEHICLE_PRESETS.ff_compact.assist,
        DRIVING_MODES.Comfort,
        12,
        0,
        0,
        0,
        1 / 120,
        result,
      );
    return result.steerAngleRad;
  };
  expect(sample(50, 5)).toBeCloseTo(sample(100, 5) * 0.5);
  expect(sample(150, 5)).toBeCloseTo(sample(100, 5) * 1.5);
  expect(sample(50, 60)).toBeCloseTo(sample(150, 60));
  expect(sample(50, 5, false)).toEqual(sample(150, 5, false));
});
