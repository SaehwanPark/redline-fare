import { describe, expect, it } from 'vitest';
import { legendPreset } from '../src/shared/circuit/legends';
import { TrackDynamics } from '../src/physics/track-dynamics';

const p = legendPreset('one');
const track = p.track!;
const battery = track.electric!;
const dt = 1 / 120;

function bench(initialKWh = battery.initialKWh) {
  const dynamics = new TrackDynamics({ ...track, electric: { ...battery, initialKWh } });
  const electric = dynamics.electric!,
    hybrid = dynamics.hybrid!;
  // An oversupplied rear axle makes the individual power limits observable.
  function pull(kmh: number, shiftedFrom = 7, brake = 0) {
    const out = {
      frontLeftTorqueNm: 0,
      frontRightTorqueNm: 0,
      rearLeftTorqueNm: 4000,
      rearRightTorqueNm: 4000,
      engineBrakeRearExtraN: 0,
      tcsActive: false,
      shiftedFrom,
      shiftedTo: 7,
    };
    Object.assign(dynamics.input, { speed: kmh / 3.6, throttle: brake ? 0 : 1, rpm: 9300, brake });
    dynamics.drive(p, out, dt);
    const kw =
      ((dynamics.axleFrontNm + dynamics.axleRearNm) * kmh) /
      (3600 * p.wheelRadiusM * p.drivetrain.drivetrainEfficiency);
    expect(kw).toBeCloseTo(hybrid.outputKW, 8);
    expect(electric.motorKW).toBeCloseTo(hybrid.crankKW + hybrid.frontKW + hybrid.compressorKW, 8);
    return kw;
  }
  return { pull, dynamics, electric, hybrid };
}

describe('V6 hybrid', () => {
  it('keeps both front machines pulling through the rear clutch interruption', () => {
    const { pull, hybrid, dynamics } = bench();
    expect(pull(305, 6)).toBeCloseTo(240);
    expect(dynamics.axleRearNm).toBe(0);
    expect(dynamics.axleFrontNm).toBeGreaterThan(0);
    for (let i = 0; i < 15; i++) pull(305);
    expect(hybrid.engineKW).toBeCloseTo(422);
    expect(hybrid.crankKW).toBeCloseTo(120);
    expect(hybrid.outputKW).toBeCloseTo(782);
  });
  it('withdraws torque progressively at the governor and leaves overspeed to drag', () => {
    const { pull } = bench();
    expect(pull(351.4)).toBeCloseTo(782);
    expect(pull(351.7)).toBeCloseTo(391);
    expect(pull(352)).toBe(0);
    expect(pull(365)).toBe(0);
  });
  it('does not use a future deposit or count exhaust recovery as wheel output', () => {
    const { pull, hybrid, electric } = bench(0);
    expect(pull(290)).toBeCloseTo(422);
    expect(hybrid.frontKW + hybrid.crankKW + hybrid.compressorKW).toBe(0);
    expect(hybrid.generatorKW).toBeGreaterThan(0);
    for (let i = 0; i < 150; i++) {
      pull(290);
      expect(hybrid.generatorKW * hybrid.compressorKW).toBe(0);
      expect(electric.energyKWh).toBeCloseTo(
        electric.recoveredKWh - electric.deliveredKWh - electric.lossesKWh,
        10,
      );
    }
    expect(hybrid.frontKW).toBeGreaterThan(0);
  });
  it('moves the vents with the flap and restores load before brake blending', () => {
    const { pull, hybrid, electric } = bench(6);
    for (let i = 0; i < 120; i++) pull(220);
    expect(electric.opening).toBe(1);
    expect(hybrid.ventRad).toBe(0);
    expect(pull(220, 7, 0.6)).toBe(0);
    expect(electric.opening).toBe(0);
    expect(hybrid.ventRad).toBeCloseTo(0.49);
    electric.blend(3700, 220 / 3.6, dt, 3000);
    expect(electric.regenKW).toBeGreaterThan(0);
    expect(hybrid.generatorKW + electric.motorKW).toBe(0);
  });
});
