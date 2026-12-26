import { productId } from './shared/storage-keys';
import { findStored, saveValue } from './migrate-storage';

export const COURSE_MAP_KEY = productId + ':course-map:v1';
const valid = (raw: string) => raw === 'false' || raw === 'true';
// The city route and the optional road arrows have their own preferences.
export class CourseMapStore {
  enabled = true;
  temporary = false;
  constructor(private readonly storage: () => Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      const saved = findStored(storage(), COURSE_MAP_KEY, valid);
      this.enabled = saved.raw !== 'false';
      this.temporary = saved.temporary;
    } catch {
      this.temporary = true;
    }
  }
  toggle() {
    this.enabled = !this.enabled;
    try {
      saveValue(this.storage(), COURSE_MAP_KEY, String(this.enabled), valid);
      this.temporary = false;
    } catch {
      this.temporary = true;
    }
  }
  shortcut(e: KeyboardEvent) {
    if (e.code !== 'KeyK' || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return false;
    if (!e.repeat) this.toggle();
    return true;
  }
}
export const courseMap = new CourseMapStore(() => window.localStorage);
