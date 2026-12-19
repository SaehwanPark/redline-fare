import { describe, expect, it } from 'vitest';
import {
  computeEffectiveMu,
  computeTireForces,
  evaluateWideSlipPlateau,
  type TireForceOutput,
} from '../src/physics/tire-model';
import { VEHICLE_PRESETS } from '../src/shared/presets';

function makeOut(): TireForceOutput {
  return { lateralForceN: 0, longitudinalForceN: 0, gripUtilization: 0, effectiveMu: 0 };
}

describe('tire-model contracts', () => {
  const tire = VEHICLE_PRESETS.fr_coupe.tire;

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
