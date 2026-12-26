import { findStored, saveValue } from './migrate-storage';
import { recordBinding, productId } from './shared/storage-keys';
import { times } from './shared/circuit/setup';
import type { Track } from './shared/circuit/track';
import type { DriverSettings } from './shared/driver-settings';
import { mountainKey } from './shared/mountain';
import { isCar } from './shared/fleet';
import { type MountainCar } from './shared/mountain-cars';
import { RivalSeries } from './shared/mountain-rivals';

const slot = productId + ':mountain-rivals:v1';

// Rebuild the score from the actual decisions, including the original roles.
// Never write a tournament into the personal best or replay stores.
export class RivalStore {
  last: RivalSeries | null = null;
  temporary = false;
  constructor(
    private track: Track,
    private settings: DriverSettings,
  ) {
    try {
      const { raw, temporary } = findStored(localStorage, slot, (value) => !!this.parse(value));
      this.temporary = temporary;
      if (raw !== null) this.last = this.parse(raw) ?? null;
    } catch {
      this.temporary = true;
    }
  }
  private parse(raw: string) {
    try {
      if (!raw || raw.length > 4096) return;
      const { car, opponent, time, results, check } = JSON.parse(raw);
      if (
        !isCar(car) ||
        !isCar(opponent) ||
        !times.includes(time) ||
        !Array.isArray(results) ||
        results.length > 4
      )
        return;
      const series = new RivalSeries(car, opponent, time);
      for (const r of results) {
        if (series.result || !r || r.decision === 'both' || !series.settle(series.begin(), r))
          return;
      }
      if (check === this.check(series)) return series;
    } catch {
      // A denied store or malformed event does not block starting a new one.
    }
  }
  private check(series: RivalSeries) {
    const key = (id: MountainCar) => recordBinding(mountainKey(this.track, id, this.settings));
    const value = JSON.stringify([
      key(series.car),
      key(series.opponent),
      series.time,
      series.results,
    ]);
    let stamp = 2166136261;
    for (let i = 0; i < value.length; i++) stamp = Math.imul(stamp ^ value.charCodeAt(i), 16777619);
    return stamp >>> 0;
  }
  save(series: RivalSeries) {
    this.last = series;
    const { car, opponent, time, results } = series;
    try {
      saveValue(
        localStorage,
        slot,
        JSON.stringify({ car, opponent, time, results, check: this.check(series) }),
        (value) => !!this.parse(value),
      );
      this.temporary = false;
    } catch {
      this.temporary = true;
    }
  }
}

export interface RivalMatch {
  series: RivalSeries;
  leg: ReturnType<RivalSeries['begin']>;
  store: RivalStore;
  next: () => void;
}
