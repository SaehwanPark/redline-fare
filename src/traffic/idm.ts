export interface IdmParams {
  readonly desiredSpeedMs: number;
  readonly maxAccelMs2: number;
  readonly comfortDecelMs2: number;
  readonly minGapM: number;
  readonly timeHeadwaySec: number;
}

/**
 * Pure simplified Intelligent Driver Model (IDM) longitudinal acceleration.
 * Uses O(1) leader headway gap from a 1D lane array rather than 3D raycasts.
 */
export function computeIdmAcceleration(
  speedMs: number,
  leaderGapM: number,
  leaderSpeedMs: number,
  params: Readonly<IdmParams>,
): number {
  const v = Math.max(0, speedMs);
  const v0 = Math.max(0.5, params.desiredSpeedMs);
  const a = Math.max(0.1, params.maxAccelMs2);
  const b = Math.max(0.1, params.comfortDecelMs2);

  // Free-road term (exponent delta = 4 approximated cheaply by squaring twice)
  const vRatio = v / v0;
  const r2 = vRatio * vRatio;
  const freeTerm = 1 - r2 * r2;

  if (!Number.isFinite(leaderGapM) || leaderGapM > 140) {
    return clampAccel(a * freeTerm, -b * 2.4, a);
  }

  const deltaV = v - Math.max(0, leaderSpeedMs);
  const sStar =
    params.minGapM + Math.max(0, v * params.timeHeadwaySec + (v * deltaV) / (2 * Math.sqrt(a * b)));
  const safeGap = Math.max(leaderGapM, 0.35);
  const intRatio = sStar / safeGap;
  const accel = a * (freeTerm - intRatio * intRatio);
  return clampAccel(accel, -b * 2.8, a);
}

function clampAccel(val: number, min: number, max: number): number {
  if (val < min) return min;
  if (val > max) return max;
  return val;
}
