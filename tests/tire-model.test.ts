import { describe, expect, it } from 'vitest';
import {
  computeEffectiveMu,
  computeTireForces,
  evaluateWideSlipPlateau,
  type TireForceOutput,
} from '../src/physics/tire-model';
import { VEHICLE_PRESETS } from '../src/shared/presets';
import { cornerSupport } from '../src/physics/rolling-grip';

function makeOut(): TireForceOutput {
  return { lateralForceN: 0, longitudinalForceN: 0, gripUtilization: 0, effectiveMu: 0 };
}

describe('tire-model contracts', () => {
  const tire = VEHICLE_PRESETS.fr_coupe.tire;

  it('builds cornering force sooner without raising the friction limit or changing a slide', () => {
    const force = (angle: number, stiffness: number) =>
      computeTireForces(tire, 1, 3400, angle, 0, true, makeOut(), stiffness);
    const base = force(0.025, 1);
    const helped = force(0.025, 2.85);
    expect(helped.effectiveMu).toBe(base.effectiveMu);
    expect(-helped.lateralForceN).toBeGreaterThan(-base.lateralForceN);
    expect(-helped.lateralForceN).toBeLessThanOrEqual(base.effectiveMu * 3400);
    expect(force(-0.025, 2.85).lateralForceN).toBeCloseTo(-helped.lateralForceN);
    for (const angle of [0, 0.3, 0.9]) expect(force(angle, 2.85)).toEqual(force(angle, 1));
  });

  it('helps both directions in a city bend and releases for intentional slides', () => {
    const city = 65 / 3.6;
    for (const steer of [-0.2, 0.2]) {
      expect(cornerSupport(city, steer, 0, 0)).toBe(1);
      expect(cornerSupport(5, steer, 0, 0)).toBe(0);
      expect(cornerSupport(-city, steer, 0, 0)).toBe(0);
      expect(cornerSupport(city, steer, 1, 0)).toBe(0);
      expect(cornerSupport(city, steer, 0, 0.15)).toBe(0);
      expect(cornerSupport(35, steer, 0, 0)).toBe(0);
    }
    expect(cornerSupport(city, 0, 0, 0)).toBe(0);
  });

  it('maintains a flat Wide Slip Plateau without a cliff-edge drop', () => {
    const start = evaluateWideSlipPlateau(
      tire.slipAnglePlateauStartRad,
      tire.slipAnglePlateauStartRad,
      tire.slipAnglePlateauEndRad,
      tire.slipAngleFloorFactor,
      1.0,
    );
    const mid = evaluateWideSlipPlateau(
      (tire.slipAnglePlateauStartRad + tire.slipAnglePlateauEndRad) * 0.5,
      tire.slipAnglePlateauStartRad,
      tire.slipAnglePlateauEndRad,
      tire.slipAngleFloorFactor,
      1.0,
    );
    const end = evaluateWideSlipPlateau(
      tire.slipAnglePlateauEndRad,
      tire.slipAnglePlateauStartRad,
      tire.slipAnglePlateauEndRad,
      tire.slipAngleFloorFactor,
      1.0,
    );
    const past = evaluateWideSlipPlateau(
      tire.slipAnglePlateauEndRad + 0.15,
      tire.slipAnglePlateauStartRad,
      tire.slipAnglePlateauEndRad,
      tire.slipAngleFloorFactor,
      1.0,
    );

    expect(start).toBeCloseTo(1.0, 5);
    expect(mid).toBeCloseTo(1.0, 5);
    expect(end).toBeCloseTo(1.0, 5);
    expect(past).toBeGreaterThanOrEqual(tire.slipAngleFloorFactor);
    expect(past).toBeLessThanOrEqual(1.0);
  });

  it('produces zero forces on zero load or zero surface grip', () => {
    const out = makeOut();
    computeTireForces(tire, 1.0, 0, 0.2, 0.2, true, out);
    expect(out.lateralForceN).toBe(0);
    expect(out.longitudinalForceN).toBe(0);
    expect(out.gripUtilization).toBe(0);

    computeTireForces(tire, 0, 3000, 0.2, 0.2, true, out);
    expect(out.lateralForceN).toBe(0);
    expect(out.longitudinalForceN).toBe(0);
  });

  it('is anti-symmetric in slip angle and respects the combined friction ellipse', () => {
    const pos = makeOut();
    const neg = makeOut();
    computeTireForces(tire, 1.0, 3400, 0.15, 0, true, pos);
    computeTireForces(tire, 1.0, 3400, -0.15, 0, true, neg);

    expect(pos.lateralForceN).toBeLessThan(0);
    expect(neg.lateralForceN).toBeCloseTo(-pos.lateralForceN, 6);

    const combined = makeOut();
    computeTireForces(tire, 1.0, 3400, 0.2, 0.25, true, combined);
    const maxForce = combined.effectiveMu * 3400;
    const totalForce = Math.hypot(combined.lateralForceN, combined.longitudinalForceN);
    expect(totalForce).toBeLessThanOrEqual(maxForce + 1e-3);
    expect(combined.gripUtilization).toBeGreaterThan(1.0);
  });

  it('reduces effective mu under heavier vertical load (load sensitivity)', () => {
    const lightMu = computeEffectiveMu(tire, 1.0, 1800, true);
    const heavyMu = computeEffectiveMu(tire, 1.0, 5200, true);
    expect(lightMu).toBeGreaterThan(heavyMu);
  });
});
