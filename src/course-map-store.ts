import { readStoredValue } from './migrate-storage';

export const COURSE_MAP_KEY = 'redline-fare:course-map:v1';
// The city route and the optional road arrows have their own preferences.
export class CourseMapStore {
  enabled = true;
  temporary = false;
  constructor(private readonly storage: () => Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      this.enabled = readStoredValue(storage(), COURSE_MAP_KEY) !== 'false';
    } catch {
      this.temporary = true;
    }
  }
  toggle() {
    this.enabled = !this.enabled;
    try {
      this.storage().setItem(COURSE_MAP_KEY, String(this.enabled));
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
