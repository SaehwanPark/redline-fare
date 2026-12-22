import { CURB_STOP_MAX_SPEED_KMH, type CurbStopStyle } from '../shared/phase2-types';
import type { CurbAnchor } from '../shared/road-graph';

export const CURB_STOP_ALIGN_SEC = 0.6; // SSOT: 0.5 - 0.7s kinematic alignment
export const CURB_STOP_WAIT_SEC = 1.4; // Includes any coasting before the final alignment.
export const CURB_STOP_TOTAL_SEC = CURB_STOP_ALIGN_SEC + CURB_STOP_WAIT_SEC;
export const CURB_STOP_BRAKE_MAX_SPEED_KMH = 36.0;
export const CURB_STOP_THROTTLE_CANCEL_THRESHOLD = 0.15;

// At 120 Hz summing dt 240 times falls just short of two seconds.
export function curbTimeUp(elapsed: number): boolean {
  return elapsed >= CURB_STOP_TOTAL_SEC - 1e-9;
}

export interface CurbEntryCheckInput {
  readonly anchor: Readonly<CurbAnchor>;
  readonly carX: number;
  readonly carZ: number;
  readonly carFwdX: number;
  readonly carFwdZ: number;
  readonly speedKmh: number;
  readonly brakeActive: boolean;
  readonly brakeHoldSec: number;
}

/**
 * Pure trigger check matching SSOT §4:
 * - Inside curb zone (1.8-2.0x car length rectangle around anchor)
 * - Speed <= 30 km/h (or <= 36 km/h while holding brake >= 0.35s)
 * - Heading within +-90 deg of lane direction
 */
export function isInsideCurbZone(input: CurbEntryCheckInput): boolean {
  const dx = input.carX - input.anchor.pos.x;
  const dz = input.carZ - input.anchor.pos.z;
  const along = Math.abs(dx * input.anchor.dirX + dz * input.anchor.dirZ);
  const lateral = Math.abs(dx * input.anchor.rightX + dz * input.anchor.rightZ);
  if (along > input.anchor.lengthM * 0.52 || lateral > input.anchor.widthM * 0.55) {
    return false;
  }

  const alignDot = input.carFwdX * input.anchor.dirX + input.carFwdZ * input.anchor.dirZ;
  if (alignDot < 0) return false; // Must be within +-90 deg of lane travel direction

  const speedOk =
    input.speedKmh <= CURB_STOP_MAX_SPEED_KMH ||
    (input.brakeActive &&
      input.brakeHoldSec >= 0.35 &&
      input.speedKmh <= CURB_STOP_BRAKE_MAX_SPEED_KMH);
  return speedOk;
}

export interface EntryStyleSample {
  /** Peak absolute slip angle (deg) recorded in the recent approach window (~1.5s). */
  readonly recentPeakSlipDeg: number;
  /** True if handbrake was used aggressively in approach window. */
  readonly recentHandbrakeUsed: boolean;
  /** Most negative longitudinal G (braking) in recent approach window. */
  readonly recentMinLongG: number;
  /** Peak combined tire grip utilization (0..1.5+) in approach window. */
  readonly recentMaxGripUtil: number;
}

/**
 * Pure curb-stop style classifier:
 * - Stylish: drift angle >= 12 deg (or handbrake slide entry >= 8 deg)
 * - Skid: heavy braking <= -0.68G or full tire skid utilization >= 0.96
 * - Smooth: controlled low-G entry
 */
export function classifyCurbStopStyle(sample: EntryStyleSample): CurbStopStyle {
  if (
    sample.recentPeakSlipDeg >= 12 ||
    (sample.recentHandbrakeUsed && sample.recentPeakSlipDeg >= 7)
  ) {
    return 'Stylish';
  }
  if (sample.recentMinLongG <= -0.68 || sample.recentMaxGripUtil >= 0.96) {
    return 'Skid';
  }
  return 'Smooth';
}

/** Monotone cubic Hermite alignment, ending at rest. Default yaw starts at rest too. */
export function easeAlignT(t01: number, initialSlope = 0): number {
  const c = Math.max(0, Math.min(1, t01));
  const inv = 1 - c;
  return c * c * (3 - 2 * c) + Math.min(3, Math.max(0, initialSlope)) * c * inv * inv;
}

export function lerpAngleShortest(fromRad: number, toRad: number, t: number): number {
  let diff = (toRad - fromRad + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  diff -= Math.PI;
  return fromRad + diff * t;
}
