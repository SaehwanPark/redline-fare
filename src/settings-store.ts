import { productId } from './shared/storage-keys';
import { findStored, saveValue, jsonValidator } from './migrate-storage';
import {
  DEFAULT_SETTINGS,
  parseDriverSettings,
  type DriverSettings,
} from './shared/driver-settings';

export const SETTINGS_KEY = productId + ':settings:v1';

// Existing versions saved partial preferences. Require a recognized setting
// before a malformed slot can displace a usable previous version.
const valid = jsonValidator((data) => {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const parsed = parseDriverSettings(data);
  return Object.keys(parsed).some((name) => {
    const k = name as keyof DriverSettings;
    const value = (data as Partial<DriverSettings>)[k];
    if (value && typeof value === 'object') {
      const fields = parsed[k];
      return (
        typeof fields === 'object' &&
        Object.entries(fields).some(
          ([id, n]) => Object.hasOwn(value, id) && Reflect.get(value, id) === n,
        )
      );
    }
    return parsed[k] === value;
  });
});

/** Device preferences are independent of the driver's balance and garage. */
export class SettingsStore {
  current: DriverSettings = DEFAULT_SETTINGS;
  temporary = false;

  constructor(private readonly storage: () => Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      const { raw: saved, temporary } = findStored(storage(), SETTINGS_KEY, valid);
      this.temporary = temporary;
      if (saved !== null) this.current = parseDriverSettings(JSON.parse(saved));
    } catch {
      this.temporary = true;
    }
  }

  save(next: DriverSettings) {
    this.current = next;
    try {
      saveValue(this.storage(), SETTINGS_KEY, JSON.stringify(next), valid);
      this.temporary = false;
    } catch {
      this.temporary = true;
    }
  }
}
