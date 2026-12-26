import { readStoredValue } from './migrate-storage';
import { readView, type ViewPreferences } from './shared/drive-view';

export const VIEW_KEY = 'redline-fare:camera:v1';

export class ViewStore {
  current = readView(null);
  temporary = false;
  constructor(private readonly storage: () => Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      const raw = readStoredValue(storage(), VIEW_KEY);
      if (raw !== null) this.current = readView(JSON.parse(raw));
    } catch {
      this.temporary = true;
    }
  }
  mode(previousHood = false) {
    return this.current.mode ?? (previousHood ? 'hood' : 'chase');
  }
  change(patch: Partial<ViewPreferences>) {
    this.current = readView({ ...this.current, ...patch });
    try {
      this.storage().setItem(VIEW_KEY, JSON.stringify(this.current));
      this.temporary = false;
    } catch {
      this.temporary = true;
    }
  }
}
export const viewStore = new ViewStore(() => window.localStorage);
