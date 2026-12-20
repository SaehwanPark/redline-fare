import { readStoredValue } from './migrate-storage';
import type { SaveIssue } from './shared/phase2-types';
import {
  createInitialProgression,
  parseProgressionState,
  passExam,
  type ProgressionState,
} from './shared/progression';

export const SAVE_KEY = 'redline-fare:progression:v1';
export const PREVIOUS_SAVE_KEY = SAVE_KEY + ':previous';
type SaveStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

// Each page owns its in-memory drive. Only replace the exact save it started
// from, or the last one it successfully wrote.
export class ProgressionStore {
  private expected: string | null = null;
  private needsRecovery = false;
  private issue: SaveIssue = null;

  constructor(private readonly getStorage: () => SaveStorage) {}

  get saveIssue(): SaveIssue {
    return this.issue;
  }

  get unreadable(): boolean {
    return this.needsRecovery;
  }

  previous(): ProgressionState | null {
    try {
      const previous = readStoredValue(this.getStorage(), PREVIOUS_SAVE_KEY);
      return previous === null ? null : parseProgressionState(JSON.parse(previous));
    } catch {
      return null;
    }
  }

  load(): ProgressionState {
    this.expected = null;
    this.issue = null;
    this.needsRecovery = false;
    try {
      const storage = this.getStorage();
      this.expected = readStoredValue(storage, SAVE_KEY);
      readStoredValue(storage, PREVIOUS_SAVE_KEY);
      readStoredValue(storage, SAVE_KEY + ':recovery');
    } catch {
      this.issue = 'unavailable';
      return createInitialProgression();
    }
    if (this.expected !== null) {
      try {
        const state = parseProgressionState(JSON.parse(this.expected));
        if (state) return state;
      } catch {
        // Malformed JSON needs the same recovery copy as an invalid save.
      }
      this.needsRecovery = true;
    }
    return createInitialProgression();
  }

  checkForChange(): void {
    try {
      if (readStoredValue(this.getStorage(), SAVE_KEY) !== this.expected) this.issue = 'changed';
    } catch {
      this.issue = 'unavailable';
    }
  }

  /** The caller keeps the advanced state even if storage is unavailable or stale. */
  completeExam(state: ProgressionState, exam: 'skills' | 'road'): ProgressionState {
    const next = passExam(state, exam);
    if (next !== state) this.save(next);
    return next;
  }

  save(state: Readonly<ProgressionState>): void {
    this.write(state, false);
  }

  /** Called only after preview and confirmation. Do not reset the live city
   * unless the replacement has succeeded. Keep the last replaced save. */
  restore(state: Readonly<ProgressionState>): SaveIssue {
    this.write(state, true);
    return this.issue;
  }

  private write(state: Readonly<ProgressionState>, restore: boolean): void {
    try {
      const storage = this.getStorage();
      const next = JSON.stringify(state);
      // The storage event can arrive after this input or settlement.
      const current = readStoredValue(storage, SAVE_KEY);
      if (current !== this.expected && (restore || current !== next)) {
        this.issue = 'changed';
        return;
      }
      if (current !== next) {
        const copyKey = this.needsRecovery
          ? SAVE_KEY + ':recovery'
          : restore
            ? PREVIOUS_SAVE_KEY
            : null;
        const previous = copyKey ? storage.getItem(copyKey) : null;
        let copied = false;
        let applied = false;
        try {
          if (copyKey && current !== null) {
            storage.setItem(copyKey, current);
            copied = true;
          }
          if (restore && readStoredValue(storage, SAVE_KEY) !== current) {
            this.issue = 'changed';
            return;
          }
          storage.setItem(SAVE_KEY, next);
          applied = true;
        } finally {
          // A quota failure on the second write must not cost the driver
          // the previous restore point. Leave intervening tab edits alone.
          if (!applied && copied && copyKey && storage.getItem(copyKey) === current) {
            if (previous === null) storage.removeItem(copyKey);
            else storage.setItem(copyKey, previous);
          }
        }
      }
      this.expected = next;
      this.needsRecovery = false;
      this.issue = null;
    } catch {
      // A later settlement or garage action can retry without losing the baseline.
      this.issue = 'unavailable';
    }
  }
}
