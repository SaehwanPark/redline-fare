import { describe, expect, it } from 'vitest';
import { legendPreset } from '../src/shared/circuit/legends';
import { DRIVING_MODES } from '../src/shared/presets';
import { createDrivetrainState, stepDrivetrain } from '../src/physics/drivetrain';
import { TrackDynamics, aerodynamicLoads } from '../src/physics/track-dynamics';
import { ElectricDrive } from '../src/physics/electric-drive';

const p = legendPreset('idr');
const track = p.track!;
const spec = track.electric!;
const dt = 1 / 120;

describe('single reduction electric prototype', () => {
  it('keeps the rotors coupled through launch, cruise, overspeed and shift requests', () => {
    const state = createDrivetrainState(p.drivetrain);
    const d = new TrackDynamics(track);
    const out = {
      frontLeftTorqueNm: 0,
      frontRightTorqueNm: 0,
      rearLeftTorqueNm: 0,
      rearRightTorqueNm: 0,
      engineBrakeRearExtraN: 0,
      tcsActive: false,
      shiftedFrom: 1,
      shiftedTo: 1,
    };
    expect(state.engineRpm).toBe(0);
    expect(d.cylinders).toBe(0);
    let peak = 0;
    for (let i = 0; i <= 320; i++) {
      const speed = i / 3.6;
      stepDrivetrain(
        state,
        p.drivetrain,
        DRIVING_MODES.Sport,
        1,
        0,
        speed,
        p.wheelRadiusM,
        0,
        i % 2 ? 1 : -1,
        dt,
        out,
      );
      Object.assign(d.input, { speed, throttle: 1, rpm: state.engineRpm });
      d.drive(p, out, dt);
      const omega = speed / p.wheelRadiusM;
      const kw =
        ((d.axleFrontNm + d.axleRearNm) * omega) / 1000 / p.drivetrain.drivetrainEfficiency;
      expect(kw).toBeCloseTo(d.electric!.motorKW, 8);
      expect(kw).toBeLessThanOrEqual(500 + 1e-10);
      peak = Math.max(kw, peak);
      expect(out.shiftedTo).toBe(1);
      expect(out.shiftedFrom).toBe(1);
      expect(state.engineRpm).toBeCloseTo((omega * 8.4 * 30) / Math.PI, 7);
      if (i === 0) expect((d.axleFrontNm + d.axleRearNm) / (8.4 * 0.97)).toBeCloseTo(650);
      if (i > 260) expect(kw).toBe(0);
    }
    expect(peak).toBeCloseTo(500);
  });
  it('reduces drag and both loads at fixed speed and shuts the flap on the first brake tick', () => {
    const d = new TrackDynamics(track),
      e = d.electric!;
    const sample = () => {
      aerodynamicLoads(track, p.dragAreaCdA, 60 ** 2, d);
      return [d.dragN, d.frontDownN, d.rearDownN];
    };
    const full = sample();
    for (let step = 0; step < 6; step++) {
      for (let i = 0; i < 60; i++) e.begin(60, 1, 0, 0, 13369, dt);
      e.begin(60, 1, 0, 3.9, 13369, dt);
      expect(e.opening).toBe(0);
    }
    for (let i = 0; i < 102; i++) e.begin(60, 1, 0, 0, 13369, dt);
    e.begin(60, 0.7, 0, 3.9, 13369, dt);
    expect(e.opening).toBe(1);
    const reduced = sample();
    full.forEach((v, i) => expect(reduced[i]).toBeCloseTo(v * 0.8));
    e.begin(60, 1, 0.01, 0, 13369, dt);
    expect(e.opening).toBe(0);
    expect(sample()).toEqual(full);
    for (let i = 0; i < 60; i++) e.begin(60, 1, 0, 9.81, 13369, dt);
    expect(e.opening).toBe(0);
  });
  it('replaces lost regenerative force with friction through the charge ceiling', () => {
    for (const initialKWh of [0, 80, spec.capacityKWh - 0.0001, spec.capacityKWh]) {
      const d = new ElectricDrive({ ...spec, initialKWh });
      for (let i = 0; i < 4; i++) d.blend(4200, 55, dt, 3600);
      expect(d.regenN + d.frictionN).toBeCloseTo(16800);
      expect(d.energyKWh).toBeLessThanOrEqual(spec.capacityKWh);
      if (initialKWh === spec.capacityKWh) expect(d.frictionN).toBe(16800);
      else expect(d.regenN).toBeGreaterThan(0);
      if (initialKWh < 90) expect(d.regenKW).toBeCloseTo(spec.chargeKW);
      expect(d.energyKWh).toBeCloseTo(initialKWh + d.recoveredKWh - d.lossesKWh, 10);
    }
  });
  it('cannot borrow energy from future braking or charge and drive in the same tick', () => {
    const d = new ElectricDrive({ ...spec, initialKWh: 0.0001 });
    expect(d.supply(500, dt)).toBeLessThan(1);
    d.blend(2000, 50, dt, 2000);
    expect(d.energyKWh).toBe(0);
    expect(d.regenN).toBe(0);
    d.begin(50, 0, 1, 0, 11000, dt);
    expect(d.supply(0, dt)).toBe(0);
    d.blend(2000, 50, dt, 2000);
    expect(d.energyKWh).toBeGreaterThan(0);
    expect(d.energyKWh).toBeCloseTo(0.0001 + d.recoveredKWh - d.deliveredKWh - d.lossesKWh, 12);
  });
});
