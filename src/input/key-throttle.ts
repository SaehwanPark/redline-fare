/** First tick also clears the curb-stop wait. Full pedal after 0.4 s at 120 Hz. */
export function keyThrottle(ticks: number): number {
  return ticks <= 0 ? 0 : 0.16 + 0.84 * Math.min(1, (ticks - 1) / 47);
}
