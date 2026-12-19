import { clamp, sign } from './math';

/**
 * ETS2-style nonlinear mouse steering response curve shared by physics and input adapter.
 * Fine precision near center with progressive authority toward full lock.
 */
export function applyMouseSteerCurve(
  rawNorm: number,
  sensitivity: number,
  exponent: number,
): number {
  const clamped = clamp(rawNorm * sensitivity, -1, 1);
  return sign(clamped) * Math.pow(Math.abs(clamped), Math.max(1.0, exponent));
}
