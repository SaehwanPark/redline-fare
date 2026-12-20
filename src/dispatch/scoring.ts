import { clamp } from '../shared/math';
import type { CurbStopStyle, PassengerTier, SettlementReport } from '../shared/phase2-types';
import { PASSENGER_TIERS } from './tiers';

export interface RideMetricsInput {
  readonly callId: number;
  readonly tier: PassengerTier;
  readonly passengerName: string;
  readonly baseFare: number;
  readonly surgeMultiplier: number;
  readonly etaSec: number;
  readonly durationSec: number;
  readonly pickupStyle: CurbStopStyle;
  readonly dropoffStyle: CurbStopStyle;
  readonly satisfaction: number;
  readonly collisionsDuringRide: number;
  readonly exemptCollisionsDuringRide: number;
  readonly totalCollisionImpulseNs: number;
  readonly nearMisses: number;
  readonly peakCombo: number;
  readonly riskMultiplier: number;
  readonly driftSeconds: number;
  readonly peakSpeedMs: number;
  readonly smartDetourAwarded: boolean;
  readonly vehiclePrestigeMultiplier?: number;
  readonly potholesHitDuringRide?: number;
}

function bonusForStyle(tier: PassengerTier, style: CurbStopStyle): number {
  const spec = PASSENGER_TIERS[tier];
  switch (style) {
    case 'Smooth':
      return spec.smoothStopBonus;
    case 'Skid':
      return -spec.skidStopPenalty;
    case 'Stylish':
      return spec.stylishStopBonus;
  }
}

/**
 * Pure passenger settlement calculator separating VIP comfort, Late rush ETA,
 * and Thrill drift/multiplier rules with durability repair deduction (100% performance kept).
 */
export function computeSettlementReport(input: RideMetricsInput): SettlementReport {
  const spec = PASSENGER_TIERS[input.tier];
  const arrivedInTime = input.durationSec <= input.etaSec;
  const timeSlackSec = Math.max(0, input.etaSec - input.durationSec);
  const overtimeSec = Math.max(0, input.durationSec - input.etaSec);

  let satisfaction = input.satisfaction;
  satisfaction += bonusForStyle(input.tier, input.pickupStyle) * 0.35;
  satisfaction += bonusForStyle(input.tier, input.dropoffStyle) * 0.65;
  if (input.tier === 'late' && !arrivedInTime) {
    satisfaction -= Math.min(35, overtimeSec * 2.5);
  }
  satisfaction = clamp(satisfaction, 5, 100);

  const stars = clamp(Math.round((satisfaction / 100) * 5 * 2) / 2, 1, 5);
  const baseFare = Math.round(input.baseFare * input.surgeMultiplier);

  // Tier-specific tip / time / thrill breakdown
  let tipBonus: number;
  let timeBonus = 0;
  let thrillBonus = 0;

  if (input.tier === 'standard_vip') {
    const smoothFactor =
      input.dropoffStyle === 'Smooth' ? 1.0 : input.dropoffStyle === 'Stylish' ? 0.2 : 0;
    tipBonus = Math.round(
      Math.max(0, (satisfaction - 65) * 0.65) + smoothFactor * spec.smoothStopBonus,
    );
  } else if (input.tier === 'late') {
    timeBonus = arrivedInTime
      ? Math.round(12 + timeSlackSec * 1.4 + (input.dropoffStyle === 'Skid' ? 6 : 0))
      : 0;
    tipBonus = arrivedInTime ? Math.round((satisfaction / 100) * 8) : 0;
  } else {
    // Thrill tier rewards drift time, high speed bursts, stylish entry, and mode multiplier
    const speedBurstBonus = Math.max(0, input.peakSpeedMs - 16) * 1.2;
    const rawThrill =
      input.driftSeconds * 11 +
      speedBurstBonus +
      (input.dropoffStyle === 'Stylish' ? spec.stylishStopBonus : 0);
    thrillBonus = Math.round(rawThrill * clamp(input.riskMultiplier, 1.0, 3.5));
    tipBonus = Math.round(input.peakCombo * 3);
  }

  const nearMissBonus = Math.round(
    input.nearMisses * spec.nearMissValue * Math.max(1, input.riskMultiplier * 0.75),
  );
  const detourBonus = input.smartDetourAwarded ? 18 : 0;
  const prestigeMult = clamp(input.vehiclePrestigeMultiplier ?? 1.0, 1.0, 2.0);
  const vehiclePrestigeBonus = Math.round(baseFare * (prestigeMult - 1.0));

  // Durability policy: car performance stays 100%, wallet absorbs repair cost from impulse
  const repairDeduction = Math.round(
    input.collisionsDuringRide * 6 + input.totalCollisionImpulseNs * 0.0022,
  );

  const netFare =
    baseFare +
    vehiclePrestigeBonus +
    tipBonus +
    timeBonus +
    thrillBonus +
    detourBonus +
    nearMissBonus -
    repairDeduction;
  const totalPayout = Math.max(5, netFare);

  return {
    callId: input.callId,
    tier: input.tier,
    passengerName: input.passengerName,
    arrivedInTime,
    // Keep the same precision as the arrival check, including the last tick.
    durationSec: input.durationSec,
    etaSec: input.etaSec,
    pickupStyle: input.pickupStyle,
    dropoffStyle: input.dropoffStyle,
    satisfaction: Math.round(satisfaction),
    stars,
    baseFare,
    tipBonus,
    timeBonus,
    thrillBonus,
    detourBonus,
    nearMissBonus,
    repairDeduction,
    minimumFareTopUp: totalPayout - netFare,
    totalPayout,
    collisionsDuringRide: input.collisionsDuringRide,
    exemptCollisionsDuringRide: input.exemptCollisionsDuringRide,
    nearMisses: input.nearMisses,
    peakCombo: input.peakCombo,
    driftSeconds: Number(input.driftSeconds.toFixed(2)),
    smartDetourAwarded: input.smartDetourAwarded,
    vehiclePrestigeBonus,
    potholesHitDuringRide: input.potholesHitDuringRide ?? 0,
    dialogue: spec.dropoffLines[input.dropoffStyle],
  };
}
