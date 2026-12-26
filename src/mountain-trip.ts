import { findStored, jsonValidator, saveValue } from './migrate-storage';
import { storageKeys } from './shared/storage-keys';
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

  private valid = jsonValidator((data) => {
    if (
      !data ||
      typeof data !== 'object' ||
      !('key' in data) ||
      typeof data.key !== 'string' ||
      !storageKeys(this.key).includes(data.key) ||
      !('down' in data) ||
      !('up' in data) ||
      !('total' in data)
    )
      return false;
    const { down, up, total } = data;
    return (
      typeof down === 'number' &&
      typeof up === 'number' &&
      down >= this.minTicks &&
      up >= this.minTicks &&
      Number.isFinite(total) &&
      total === down + up
    );
  });

  private read() {
    try {
      const { raw, temporary } = findStored(localStorage, this.key, this.valid);
      this.unsaved = temporary;
      return raw === null ? null : (JSON.parse(raw).total as number);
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
          saveValue(localStorage, key, JSON.stringify({ key, down, up, total }), this.valid);
          this.unsaved = false;
          this.best = total;
        } catch {
          this.unsaved = true;
        }
      }
    }
    return true;
  }
}
