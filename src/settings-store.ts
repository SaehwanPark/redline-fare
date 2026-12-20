import { readStoredValue } from './migrate-storage';
import {
  DEFAULT_SETTINGS,
  parseDriverSettings,
  type DriverSettings,
} from './shared/driver-settings';

export const SETTINGS_KEY = 'redline-fare:settings:v1';

/** Device preferences are independent of the driver's balance and garage. */
export class SettingsStore {
  current: DriverSettings = DEFAULT_SETTINGS;
  temporary = false;

  constructor(private readonly storage: () => Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      const saved = readStoredValue(storage(), SETTINGS_KEY);
      if (saved !== null) this.current = parseDriverSettings(JSON.parse(saved));
    } catch {
      this.temporary = true;
    }
  }

  save(next: DriverSettings) {
    this.current = next;
    try {
      this.storage().setItem(SETTINGS_KEY, JSON.stringify(next));
      this.temporary = false;
    } catch {
      this.temporary = true;
    }
  }
}
