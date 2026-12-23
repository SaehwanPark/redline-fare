import { describe, it, expect } from 'vitest';
import { legendPreset, legends, records } from '../src/shared/circuit/legends';
import { VEHICLE_PRESETS } from '../src/shared/presets';
import { TrackDynamics, aerodynamicLoads } from '../src/physics/track-dynamics';

describe('fixed circuit configurations', () => {
  it('keeps a fresh specification for each run and eight independent city cars', () => {
    expect(Object.keys(VEHICLE_PRESETS)).toHaveLength(8);
    for (const car of legends) {
      const p = legendPreset(car);
      expect(p.track?.model).toBe(car);
      expect(records[car]).toBeGreaterThan(0);
      p.tire.peakMu = 0;
      expect(legendPreset(car).tire.peakMu).toBeGreaterThan(0);
      expect(VEHICLE_PRESETS[p.id].tire.peakMu).toBeGreaterThan(0);
      expect(VEHICLE_PRESETS[p.id].track).toBeUndefined();
    }
  });
  it('matches the separate front and rear loads and uses different transmissions', () => {
    const a = legendPreset('gt2'),
      b = legendPreset('gt3');
    const out = new TrackDynamics(a.track!);
    aerodynamicLoads(a.track!, a.dragAreaCdA, (200 / 3.6) ** 2, out);
    expect(out.frontDownN / 9.81).toBeCloseTo(70);
    expect(out.rearDownN / 9.81).toBeCloseTo(200);
    aerodynamicLoads(b.track!, b.dragAreaCdA, (285 / 3.6) ** 2, out);
    expect((out.frontDownN + out.rearDownN) / 9.81).toBeGreaterThan(1000);
    expect(a.drivetrain.gearRatios).toHaveLength(7);
    expect(b.drivetrain.gearRatios).toHaveLength(7);
    expect(b.drivetrain.gearRatios).not.toEqual(a.drivetrain.gearRatios);
  });
  it('ramps boost under power, releases on lift and leaves the high-revving six unboosted', () => {
    const a = legendPreset('gt2'),
      b = legendPreset('gt3');
    const turbo = new TrackDynamics(a.track!),
      atmospheric = new TrackDynamics(b.track!);
    const output = () => ({
      frontLeftTorqueNm: 0,
      frontRightTorqueNm: 0,
      rearLeftTorqueNm: 100,
      rearRightTorqueNm: 100,
      tcsActive: false,
      engineBrakeRearExtraN: 0,
      shiftedFrom: 3,
      shiftedTo: 3,
    });
    const step = (d: TrackDynamics, p: typeof a, rpm: number, pedal: number) => {
      Object.assign(d.input, { speed: 38, throttle: pedal, rpm });
      d.drive(p, output(), 1 / 120);
      return d.axleRearNm;
    };
    const first = step(turbo, a, 4800, 1);
    expect(first).toBeGreaterThan(0);
    for (let i = 1; i < 120; i++) step(turbo, a, 4800, 1);
    expect(turbo.boost).toBeGreaterThan(0.98);
    expect(turbo.axleRearNm).toBeGreaterThan(1.4 * first);
    expect(turbo.axleFrontNm).toBe(0);
    for (let i = 0; i < 60; i++) step(turbo, a, 4800, 0);
    expect(turbo.boost).toBeLessThan(0.01);
    expect(turbo.axleRearNm).toBe(0);
    const low = step(atmospheric, b, 2500, 1);
    expect(step(atmospheric, b, 8600, 1)).toBeGreaterThan(low);
    expect(atmospheric.boost).toBe(0);
    for (const [p, d] of [
      [a, turbo],
      [b, atmospheric],
    ] as const) {
      const shaft = output();
      shaft.rearLeftTorqueNm = shaft.rearRightTorqueNm = 4000;
      Object.assign(d.input, { speed: 80, throttle: 1, rpm: 6500 });
      d.drive(p, shaft, 1 / 120);
      expect(
        (d.axleRearNm * 80) / p.wheelRadiusM / p.drivetrain.drivetrainEfficiency / 1000,
      ).toBeCloseTo(p.track!.powerKW);
      expect(shaft.rearRightTorqueNm).toBe(shaft.rearLeftTorqueNm);
    }
  });
});
