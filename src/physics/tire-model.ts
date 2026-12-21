import { clamp, clamp01, sign, smoothstep } from '../shared/math';
import type { TireConfig } from '../shared/presets';

export interface TireForceOutput {
  lateralForceN: number;
  longitudinalForceN: number;
  gripUtilization: number;
  effectiveMu: number;
}

/**
 * Wide Slip Plateau normalized grip curve (pure, zero allocations).
 * - Linear-to-smooth ramp up to plateauStart
 * - Flat forgiving plateau between [plateauStart, plateauEnd]
 * - Gentle falloff down to floorFactor instead of a cliff-edge drop
 */
export function evaluateWideSlipPlateau(
  absSlip: number,
  plateauStart: number,
  plateauEnd: number,
  floorFactor: number,
  stiffness = 1.0,
): number {
  const safeStart = Math.max(plateauStart, 1e-4);
  const safeEnd = Math.max(plateauEnd, safeStart + 1e-4);
  const scaledSlip = absSlip * Math.max(stiffness, 0.1);

  if (scaledSlip <= safeStart) {
    // Smooth sine-like rise that stays responsive around center
    const norm = scaledSlip / safeStart;
    return Math.sin(norm * Math.PI * 0.5);
  }
  if (scaledSlip <= safeEnd) {
    return 1.0;
  }
  // Gradual decay over 4x the plateau width before settling at floorFactor
  const decaySpan = Math.max(safeEnd * 3.5, 0.35);
  const t = smoothstep(safeEnd, safeEnd + decaySpan, scaledSlip);
  return 1.0 - (1.0 - clamp01(floorFactor)) * t;
}

/**
 * Computes load-sensitive friction coefficient mu.
 * Higher vertical load increases total grip sub-linearly (realistic weight transfer balance).
 */
export function computeEffectiveMu(
  config: Readonly<TireConfig>,
  surfaceGripMult: number,
  normalLoadN: number,
  isFront: boolean,
): number {
  if (normalLoadN <= 0) return 0;
  const loadDeltaKn = (normalLoadN - config.refWheelLoadN) / 1000;
  const loadPenalty = clamp(1.0 - loadDeltaKn * config.loadSensitivity, 0.72, 1.18);
  const bias = isFront ? config.frontGripBias : 2.0 - config.frontGripBias;
  return config.peakMu * surfaceGripMult * loadPenalty * bias;
}

/**
 * Computes combined lateral and longitudinal tire forces inside a friction ellipse.
 * Writes directly into `out` to guarantee zero allocation during 120Hz physics ticks.
 */
export function computeTireForces(
  config: Readonly<TireConfig>,
  surfaceGripMult: number,
  normalLoadN: number,
  slipAngleRad: number,
  slipRatio: number,
  isFront: boolean,
  out: TireForceOutput,
  stiffness = 1,
): TireForceOutput {
  if (normalLoadN <= 1e-3 || surfaceGripMult <= 1e-4) {
    out.lateralForceN = 0;
    out.longitudinalForceN = 0;
    out.gripUtilization = 0;
    out.effectiveMu = 0;
    return out;
  }

  const effectiveMu = computeEffectiveMu(config, surfaceGripMult, normalLoadN, isFront);
  const maxForceN = effectiveMu * normalLoadN;

  const angle = Math.abs(slipAngleRad);
  // Reach the same peak with less lateral deflection. Keep the existing
  // plateau and falloff on large slides.
  const elastic = config.slipAnglePlateauStartRad / config.lateralStiffness;
  const demand = Math.max(angle, Math.min(elastic, angle * stiffness));
  const latCurve = evaluateWideSlipPlateau(
    demand,
    config.slipAnglePlateauStartRad,
    config.slipAnglePlateauEndRad,
    config.slipAngleFloorFactor,
    config.lateralStiffness,
  );
  const longCurve = evaluateWideSlipPlateau(
    Math.abs(slipRatio),
    config.slipRatioPlateauStart,
    config.slipRatioPlateauEnd,
    config.slipRatioFloorFactor,
    1.0,
  );

  // Opposing signs: positive slip angle/ratio produces resisting tire force
  const rawLat = -sign(slipAngleRad) * latCurve * maxForceN;
  const rawLong = sign(slipRatio) * longCurve * maxForceN;

  // Normalized combined utilization (0..sqrt(2)); values > 1 clamp to friction circle
  const latDemand = Math.abs(rawLat) / maxForceN;
  const longDemand = Math.abs(rawLong) / maxForceN;
  const combinedNorm = Math.hypot(latDemand, longDemand);

  if (combinedNorm > 1.0) {
    // Allow subtle extra utilization feedback while clamping actual force vector to circle
    const scale = 1.0 / combinedNorm;
    out.lateralForceN = rawLat * scale;
    out.longitudinalForceN = rawLong * scale;
    // Reflect over-limit slip gently for audio scrubbing->skid transition
    const excessSlip =
      Math.max(
        0,
        Math.abs(slipAngleRad) - config.slipAnglePlateauStartRad,
        Math.abs(slipRatio) - config.slipRatioPlateauStart,
      ) * 1.4;
    out.gripUtilization = Math.min(1.6, 1.0 + excessSlip);
  } else {
    out.lateralForceN = rawLat;
    out.longitudinalForceN = rawLong;
    out.gripUtilization = combinedNorm;
  }

  out.effectiveMu = effectiveMu;
  return out;
}
