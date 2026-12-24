import { MountainTrip } from './shared/mountain-trip';
import { FIXED_DT } from './shared/types';
import type { DriverSettings } from './shared/driver-settings';
import type { Track } from './shared/circuit/track';
import { mountainKey } from './shared/mountain';
import type { MountainCar } from './shared/mountain-cars';

export class TimedTrip extends MountainTrip {
  private readonly key: string;
  private readonly minTicks: number;
  best: number | null;
  unsaved = false;
  constructor(track: Track, car: MountainCar, settings: DriverSettings) {
    super();
    this.key = mountainKey(track, car, settings) + ':round-trip:v1';
    this.minTicks = track.length / 100 / FIXED_DT;
    this.best = this.read();
  }

  private read() {
    try {
      const data = JSON.parse(localStorage.getItem(this.key) ?? 'null');
      if (
        data?.key !== this.key ||
        !Number.isFinite(data.down) ||
        !Number.isFinite(data.up) ||
        data.down < this.minTicks ||
        data.up < this.minTicks ||
        !Number.isFinite(data.total) ||
        data.total !== data.down + data.up
      )
        return null;
      return data.total as number;
    } catch {
      return null;
    }
  }

  override finish(uphill: boolean, seconds: number, valid: boolean) {
    if (!super.finish(uphill, seconds, valid && seconds / FIXED_DT >= this.minTicks)) return false;
    if (this.stage === 'complete' && !this.invalid) {
      const { down, up, total, key } = this;
      this.best = this.read();
      if (this.best === null || total < this.best) {
        try {
          localStorage.setItem(key, JSON.stringify({ key, down, up, total }));
          this.best = total;
        } catch {
          this.unsaved = true;
        }
      }
    }
    return true;
  }
}
