import { expect, it } from 'vitest';
import { testCar } from '../dev/legends/test-car';
import { aerodynamicLoads, bumpForce, TrackDynamics } from '../src/physics/track-dynamics';
import { computeEffectiveMu } from '../src/physics/tire-model';
import { createDrivetrainState, stepDrivetrain } from '../src/physics/drivetrain';
import { DRIVING_MODES } from '../src/shared/presets';
import { LimitDriver } from '../dev/legends/driver';
import { straight } from '../dev/legends/straight';

it('scales lift and drag with dynamic pressure and gives opposite axle moments', () => {
  const p = testCar(),
    spec = p.track!,
    d = new TrackDynamics(spec);
  aerodynamicLoads(spec, p.dragAreaCdA, 30 ** 2, d);
  const { frontDownN: f, rearDownN: r, dragN } = d;
  aerodynamicLoads(spec, p.dragAreaCdA, 60 ** 2, d);
  expect(d.frontDownN).toBeCloseTo(4 * f);
  expect(d.rearDownN).toBeCloseTo(4 * r);
  expect(d.dragN).toBeCloseTo(4 * dragN);
  expect(f + r).toBeCloseTo(0.6125 * 900 * 3);
  const front = -f * p.frontAxleZM,
    rear = r * p.rearAxleZM;
  expect(front).toBeLessThan(0);
  expect(rear).toBeGreaterThan(0);
  expect(front + rear).toBeCloseTo(0.6125 * 900 * 0.3 * 1.35);
});
it('loads tyres sublinearly, engages bump stops progressively and restores ABS pressure per wheel', () => {
  const p = testCar(),
    d = new TrackDynamics(p.track!);
  const mu = (n: number) => computeEffectiveMu(p.tire, 1, n, true);
  expect(mu(3200)).toBeCloseTo(1.62 * 0.98);
  expect(mu(6400)).toBeCloseTo(mu(3200) * (1 - 3.2 * 0.011));
  expect(mu(6400) * 6400).toBeGreaterThan(mu(3200) * 3200);
  expect(bumpForce(0.78, 0.1, 1e5)).toBe(0);
  expect(bumpForce(1, 0.1, 1e5)).toBeCloseTo(4 * bumpForce(0.89, 0.1, 1e5));
  const brake = (i: number, n: number) => -d.limit(i, p, n, 1, 0, -4000, 4000, 50, 1 / 120);
  expect(brake(1, 800)).toBeCloseTo(0.94 * mu(800) * 800);
  expect(d.absMask).toBe(2);
  expect(brake(0, 4000)).toBe(4000);
  expect(brake(1, 4000)).toBeLessThan(4000);
  for (let i = 0; i < 10; i++) brake(1, 4000);
  expect(brake(1, 4000)).toBe(4000);
});
it('respects a single reduction and the seventh gear boundary', () => {
  const config = testCar().drivetrain;
  const out = {
    shiftedFrom: 0,
    shiftedTo: 0,
    frontLeftTorqueNm: 0,
    frontRightTorqueNm: 0,
    rearLeftTorqueNm: 0,
    rearRightTorqueNm: 0,
    engineBrakeRearExtraN: 0,
    tcsActive: false,
  };
  const run = (gear: number, request: -1 | 0 | 1) => {
    const state = createDrivetrainState(config);
    state.gear = gear;
    state.engineRpm = config.maxRpm;
    stepDrivetrain(state, config, DRIVING_MODES.Sport, 1, 0, 110, 0.35, 0, request, 1 / 120, out);
    return state.gear;
  };
  expect(run(6, 0)).toBe(7);
  expect(run(7, 1)).toBe(7);
  expect(run(7, -1)).toBe(6);
  config.gearRatios = [1];
  expect(run(1, 1)).toBe(1);
  expect(run(1, 0)).toBe(1);
});
it('backs up braking on the same line with weak brakes and lowers corner speed on lower grip', () => {
  const track = straight(),
    p = testCar();
  const plan = () => new LimitDriver(track, p, 731).targets;
  const base = plan();
  p.brakeForceMaxN = 10000;
  const weak = plan();
  const at = (v: Float64Array) => v.findIndex((s, i) => i > 500 && s < 90);
  expect(at(weak)).toBeGreaterThan(500);
  expect(at(weak)).toBeLessThan(at(base));
  expect(weak[1050]).toBeCloseTo(base[1050]!);
  p.tire.peakMu *= 0.8;
  expect(plan()[1050]).toBeLessThan(weak[1050]!);
});
