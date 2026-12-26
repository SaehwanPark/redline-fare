import { productId } from './shared/storage-keys';
import { findStored, saveValue, jsonValidator } from './migrate-storage';
import { readView, type ViewPreferences } from './shared/drive-view';

export const VIEW_KEY = productId + ':camera:v1';

const valid = jsonValidator((v) => {
  if (!v || typeof v !== 'object') return false;
  const view = readView(v);
  return (
    ('mode' in v && v.mode === view.mode) ||
    ('fov' in v && v.fov === view.fov) ||
    ('reduceMotion' in v && typeof v.reduceMotion === 'boolean') ||
    ('farChase' in v && typeof v.farChase === 'boolean') ||
    ('hideMeter' in v && typeof v.hideMeter === 'boolean')
  );
});
export class ViewStore {
  current = readView(null);
  temporary = false;
  constructor(private readonly storage: () => Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      const { raw, temporary } = findStored(storage(), VIEW_KEY, valid);
      this.temporary = temporary;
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
      saveValue(this.storage(), VIEW_KEY, JSON.stringify(this.current), valid);
      this.temporary = false;
    } catch {
      this.temporary = true;
    }
  }
}
export const viewStore = new ViewStore(() => window.localStorage);
