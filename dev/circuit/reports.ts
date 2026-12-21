import type { Track, TrackPosition } from '../../src/shared/circuit/track';
import type { VehicleSnapshot } from '../../src/shared/types';
import { ManeuverMetrics, yawReference } from './metrics';

// Collect a single flying lap, excluding the standing start. Keep the entry and
// exit tick of every interval so the same turn can be examined on replay.
export class FlyingLap {
  private readonly data: ManeuverMetrics;
  private readonly cuts: Uint32Array;
  private index = 0;
  private readonly corners;
  constructor(track: Track, maxTicks: number) {
    this.data = new ManeuverMetrics(yawReference(track), maxTicks);
    this.corners = track.landmarks.map(([name, i]) => ({ name, from: track.points[i]!.s }));
    this.cuts = new Uint32Array(this.corners.length);
  }
  sample(v: Readonly<VehicleSnapshot>, loc: TrackPosition) {
    if (this.index < this.corners.length && loc.s >= this.corners[this.index]!.from)
      this.cuts[this.index++] = this.data.size;
    this.data.sample(v, loc);
  }
  result() {
    if (!this.data.size) return null;
    return {
      ...this.data.totals(),
      corners: this.corners.slice(0, this.index).map(({ name, from }, i) => ({
        name,
        from,
        ...this.data.summary(
          this.cuts[i]!,
          i === this.index - 1 ? this.data.size : this.cuts[i + 1]!,
        ),
      })),
    };
  }
}
