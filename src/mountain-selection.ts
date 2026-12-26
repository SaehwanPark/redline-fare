import { readStoredValue } from './migrate-storage';
import { carGroup, fleet, isCar, type CarFilter, type CarId, type CarGroup } from './shared/fleet';

export const MOUNTAIN_SELECTION_KEY = 'redline-fare:mountain-selection:v1';
export class MountainSelection {
  car: CarId = 'ff_compact';
  opponent: CarId | null = null;
  filter: CarFilter = 'all';
  temporary = false;
  private readonly last: Partial<Record<CarGroup, CarId>> = {};

  constructor(private storage: () => Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      const text = readStoredValue(storage(), MOUNTAIN_SELECTION_KEY);
      if (!text) return;
      const value = JSON.parse(text);
      if (isCar(value?.car)) {
        this.car = value.car;
        const group = carGroup(this.car);
        if (value.filter === group) this.filter = group;
        for (const id of fleet) {
          const key = carGroup(id);
          if (value.last?.[key] === id) this.last[key] = id;
        }
        this.last[group] = this.car;
      }
      if (isCar(value?.opponent)) this.opponent = value.opponent;
    } catch {
      // An unavailable or damaged selection can't override a saved series.
    }
  }
  select(filter: CarFilter) {
    this.filter = filter;
    const car =
      filter === 'all' || carGroup(this.car) === filter
        ? this.car
        : (this.last[filter] ?? fleet.find((id) => carGroup(id) === filter)!);
    this.save(car);
    return car;
  }
  save(car: CarId, opponent = this.opponent) {
    this.car = car;
    this.opponent = opponent;
    const group = carGroup(car);
    if (this.filter !== group) this.filter = 'all';
    this.last[group] = car;
    try {
      this.storage().setItem(
        MOUNTAIN_SELECTION_KEY,
        JSON.stringify({ car, opponent, filter: this.filter, last: this.last }),
      );
      this.temporary = false;
    } catch {
      this.temporary = true;
    }
  }
}
