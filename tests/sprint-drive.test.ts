import { describe, expect, it } from 'vitest';
import { legendPreset } from '../src/shared/circuit/legends';
import { TrackDynamics, aerodynamicLoads } from '../src/physics/track-dynamics';

const p = legendPreset('evo'),
  track = p.track!,
  battery = track.electric!,
  hybrid = track.hybrid!;
function bench(initialKWh = battery.initialKWh) {
  const d = new TrackDynamics({ ...track, electric: { ...battery, initialKWh } });
  const h = d.hybrid!,
    e = d.electric!;
  function pull(kmh: number, throttle = 1, lateral = 0, shiftedFrom = 7, brake = 0) {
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
    Object.assign(d.input, { speed: kmh / 3.6, throttle, rpm: 8600, lateral, brake });
    d.drive(p, out, 1 / 120);
    expect(h.frontKW).toBeCloseTo(
      (d.axleFrontNm * kmh) / (3600 * p.wheelRadiusM * p.drivetrain.drivetrainEfficiency),
      8,
    );
    expect(h.crankKW + h.compressorKW).toBe(0);
    expect(h.outputKW).toBeLessThanOrEqual(track.powerKW);
    expect(e.motorKW).toBeCloseTo(h.frontKW, 8);
    expect(h.generatorKW).toBeLessThanOrEqual(hybrid.generatorKW + 1e-8);
    expect(e.energyKWh).toBeCloseTo(initialKWh + e.recoveredKWh - e.deliveredKWh - e.lossesKWh, 10);
    return h.frontKW;
  }
  return { pull, d, h, e };
}
describe('V4 sprint prototype', () => {
  it('reserves temporary assistance for spool-up, shifts, corner load and drag', () => {
    const { pull, d, h } = bench();
    const tip = pull(200);
    for (let i = 0; i < 180; i++) pull(200);
    expect(pull(200)).toBeCloseTo(hybrid.frontKW * 0.15);
    expect(tip).toBeGreaterThan(h.frontKW);
    expect(pull(200, 0.6)).toBe(0);
    for (const sign of [-1, 1])
      expect(pull(200, 0.6, sign * 4.2 * 9.81)).toBeCloseTo(hybrid.frontKW * 0.6);
    expect(pull(200, 1, 0, 6)).toBeCloseTo(hybrid.frontKW);
    expect(d.axleRearNm).toBe(0);
    for (let i = 0; i < 16; i++) pull(370);
    expect(h.outputKW).toBeCloseTo(853.17855, 8);
    expect(h.governor).toBe(1);
  });
  it('refuses an empty pack at rest and before the first exhaust deposit', () => {
    const { pull, h, e, d } = bench(0);
    pull(0);
    expect(d.axleFrontNm).toBe(0);
    expect(pull(300)).toBe(0);
    expect(h.generatorKW).toBeGreaterThan(0);
    expect(e.energyKWh).toBeGreaterThan(0);
    expect(pull(300)).toBeGreaterThan(0);
  });
  it('changes both downforces with the diffuser and wing, closing on the brake tick', () => {
    const { pull, d, e, h } = bench();
    for (let i = 0; i < 120; i++) pull(288);
    const measure = () => {
      aerodynamicLoads(track, p.dragAreaCdA, 80 ** 2, d);
      return [d.frontDownN, d.rearDownN, d.dragN];
    };
    const open = measure();
    expect(h.ventRad).toBe(0);
    expect(e.opening).toBe(1);
    expect(pull(288, 0, 0, 7, 0.7)).toBe(0);
    expect(e.opening).toBe(0);
    expect(h.ventRad).toBeCloseTo(0.105);
    expect(h.generatorKW).toBe(0);
    measure().forEach((value, i) => expect(open[i]! / value).toBeCloseTo(i === 2 ? 0.73 : 0.76, 8));
  });
});
