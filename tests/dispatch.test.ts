import { describe, expect, it } from 'vitest';
import { MINI_CITY_GRAPH } from '../src/data/mini-city';
import {
  CURB_STOP_ALIGN_SEC,
  easeAlignT,
  lerpAngleShortest,
  classifyCurbStopStyle,
  computeSettlementReport,
  isInsideCurbZone,
} from '../src/dispatch';

describe('Curb stop and passenger tier scoring contracts', () => {
  const anchor = MINI_CITY_GRAPH.anchorById.get('anc_city_hall_n')!;

  it('enforces curb zone bounds, heading within +-90 deg, and speed/brake thresholds', () => {
    const base = {
      anchor,
      carX: anchor.pos.x,
      carZ: anchor.pos.z,
      carFwdX: anchor.dirX,
      carFwdZ: anchor.dirZ,
      speedKmh: 22,
      brakeActive: false,
      brakeHoldSec: 0,
    };

    expect(isInsideCurbZone(base)).toBe(true);
    expect(isInsideCurbZone({ ...base, speedKmh: 40 })).toBe(false);
    expect(isInsideCurbZone({ ...base, speedKmh: 34, brakeActive: true, brakeHoldSec: 0.5 })).toBe(
      true,
    );
    // Opposite heading (>90 deg off) rejected
    expect(isInsideCurbZone({ ...base, carFwdX: -anchor.dirX, carFwdZ: -anchor.dirZ })).toBe(false);
    // Far outside curb box rejected
    expect(isInsideCurbZone({ ...base, carX: anchor.pos.x + 12 })).toBe(false);
  });

  it('aligns a perpendicular arrival without a yaw spike or overshooting the stop', () => {
    const ticks = Math.round(CURB_STOP_ALIGN_SEC * 120);
    for (const slope of [-3, 0, 1.4, 12]) {
      let prev = 0;
      for (let i = 1; i <= ticks; i++) {
        const t = easeAlignT(i / ticks, slope);
        expect(t).toBeGreaterThanOrEqual(prev);
        expect(t).toBeLessThanOrEqual(1);
        prev = t;
      }
      expect(prev).toBe(1);
    }
    const initial = 0.75 * Math.PI;
    let yaw = initial;
    for (let i = 1; i <= ticks; i++) {
      const next = lerpAngleShortest(initial, -initial, easeAlignT(i / ticks));
      expect(Math.abs(next - yaw) * 120).toBeLessThan(4);
      yaw = next;
    }
    expect(yaw).toBeCloseTo(initial + Math.PI / 2);
  });

  it('classifies Smooth, Skid, and Stylish curb stop entries accurately', () => {
    expect(
      classifyCurbStopStyle({
        recentPeakSlipDeg: 3.0,
        recentHandbrakeUsed: false,
        recentMinLongG: -0.3,
        recentMaxGripUtil: 0.45,
      }),
    ).toBe('Smooth');

    expect(
      classifyCurbStopStyle({
        recentPeakSlipDeg: 2.0,
        recentHandbrakeUsed: false,
        recentMinLongG: -0.85,
        recentMaxGripUtil: 1.0,
      }),
    ).toBe('Skid');

    expect(
      classifyCurbStopStyle({
        recentPeakSlipDeg: 18.0,
        recentHandbrakeUsed: true,
        recentMinLongG: -0.4,
        recentMaxGripUtil: 1.05,
      }),
    ).toBe('Stylish');
  });

  it('separates VIP comfort, Late rush ETA, and Thrill drift multiplier payouts', () => {
    const vipSmooth = computeSettlementReport({
      callId: 1,
      tier: 'standard_vip',
      passengerName: 'Eleanor',
      baseFare: 30,
      surgeMultiplier: 1.0,
      etaSec: 45,
      durationSec: 38,
      pickupStyle: 'Smooth',
      dropoffStyle: 'Smooth',
      satisfaction: 98,
      collisionsDuringRide: 0,
      exemptCollisionsDuringRide: 0,
      totalCollisionImpulseNs: 0,
      nearMisses: 0,
      peakCombo: 0,
      riskMultiplier: 1.0,
      driftSeconds: 0,
      peakSpeedMs: 14,
      smartDetourAwarded: true,
    });
    const vipSkid = computeSettlementReport({
      callId: 2,
      tier: 'standard_vip',
      passengerName: 'Eleanor',
      baseFare: 30,
      surgeMultiplier: 1.0,
      etaSec: 45,
      durationSec: 38,
      pickupStyle: 'Smooth',
      dropoffStyle: 'Skid',
      satisfaction: 98,
      collisionsDuringRide: 1,
      exemptCollisionsDuringRide: 0,
      totalCollisionImpulseNs: 5000,
      nearMisses: 0,
      peakCombo: 0,
      riskMultiplier: 1.0,
      driftSeconds: 0,
      peakSpeedMs: 14,
      smartDetourAwarded: false,
    });
    expect(vipSmooth.totalPayout).toBeGreaterThan(vipSkid.totalPayout);
    expect(vipSmooth.detourBonus).toBeGreaterThan(0);
    expect(vipSkid.repairDeduction).toBeGreaterThan(0);
    expect(vipSmooth.minimumFareTopUp).toBe(0);
    const minimum = computeSettlementReport({
      ...vipSkid,
      satisfaction: 5,
      surgeMultiplier: 1,
      totalCollisionImpulseNs: 20000,
      riskMultiplier: 1,
      peakSpeedMs: 10,
    });
    expect(minimum.repairDeduction).toBe(50);
    expect(minimum.minimumFareTopUp).toBe(25);
    expect(minimum.totalPayout).toBe(5);

    const lateOnTime = computeSettlementReport({
      callId: 3,
      tier: 'late',
      passengerName: 'Devon',
      baseFare: 30,
      surgeMultiplier: 1.15,
      etaSec: 40,
      durationSec: 25,
      pickupStyle: 'Smooth',
      dropoffStyle: 'Skid',
      satisfaction: 90,
      collisionsDuringRide: 0,
      exemptCollisionsDuringRide: 0,
      totalCollisionImpulseNs: 0,
      nearMisses: 2,
      peakCombo: 2,
      riskMultiplier: 1.3,
      driftSeconds: 0,
      peakSpeedMs: 20,
      smartDetourAwarded: false,
    });
    expect(lateOnTime.timeBonus).toBeGreaterThan(0);
    expect(lateOnTime.nearMissBonus).toBeGreaterThan(0);

    const thrillStylish = computeSettlementReport({
      callId: 4,
      tier: 'thrill',
      passengerName: 'Jax',
      baseFare: 30,
      surgeMultiplier: 1.25,
      etaSec: 50,
      durationSec: 40,
      pickupStyle: 'Stylish',
      dropoffStyle: 'Stylish',
      satisfaction: 92,
      collisionsDuringRide: 0,
      exemptCollisionsDuringRide: 0,
      totalCollisionImpulseNs: 0,
      nearMisses: 2,
      peakCombo: 4,
      riskMultiplier: 2.2,
      driftSeconds: 4.5,
      peakSpeedMs: 24,
      smartDetourAwarded: false,
    });
    expect(thrillStylish.thrillBonus).toBeGreaterThan(50);
    expect(thrillStylish.totalPayout).toBeGreaterThan(lateOnTime.totalPayout);
  });
});
