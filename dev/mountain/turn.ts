import type { Track } from '../../src/shared/circuit/track';

export class TurnSample {
  readonly apex: number;
  brake = NaN;
  minimum = Infinity;
  exit = NaN;
  #released = 30;
  constructor(track: Track) {
    const i = track.direction === 'forward' ? 2433 : track.points.length - 1 - 2433;
    this.apex = track.points[i]!.s;
  }
  read(s: number, kmh: number, brake: number, lateral: number) {
    const offset = s - this.apex;
    if (Number.isFinite(this.exit)) return;
    // Track a complete application even when it begins outside the apex window.
    if (offset < 0) {
      if (brake > 0.05) {
        if (this.#released >= 30) this.brake = -offset;
        this.#released = 0;
      } else this.#released++;
    }
    if (offset < -80) return;
    if (offset >= 42) {
      this.exit = lateral;
      return;
    }
    this.minimum = Math.min(kmh, this.minimum);
  }
}
