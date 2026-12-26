import { readStoredValue } from './migrate-storage';
import { fleet } from './shared/fleet';
import { mountainOrder, type MountainCar } from './shared/mountain-cars';

export const MOUNTAIN_SELECTION_KEY = 'redline-fare:mountain-selection:v1';
export class MountainSelection {
  car: MountainCar = 'ff_compact';
  opponent: MountainCar | null = null;
  temporary = false;

  constructor(private storage: () => Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      const text = readStoredValue(storage(), MOUNTAIN_SELECTION_KEY);
      if (!text) return;
      const value = JSON.parse(text);
      this.car = fleet.find((id) => id === value?.car) ?? 'ff_compact';
      this.opponent = mountainOrder.find((id) => id === value?.opponent) ?? null;
    } catch {
      // An unavailable or damaged selection can't override a saved series.
    }
  }
  save(car: MountainCar, opponent = this.opponent) {
    this.car = car;
    this.opponent = opponent;
    try {
      this.storage().setItem(MOUNTAIN_SELECTION_KEY, JSON.stringify({ car, opponent }));
      this.temporary = false;
    } catch {
      this.temporary = true;
    }
  }
}
