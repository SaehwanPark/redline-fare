import type { SaveIssue } from './shared/phase2-types';
import {
  createInitialProgression,
  parseProgressionState,
  type ProgressionState,
} from './shared/progression';

export const SAVE_KEY = 'philly-fare:progression:v1';
type SaveStorage = Pick<Storage, 'getItem' | 'setItem'>;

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

  load(): ProgressionState {
    this.expected = null;
    this.issue = null;
    this.needsRecovery = false;
    try {
      this.expected = this.getStorage().getItem(SAVE_KEY);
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
      if (this.getStorage().getItem(SAVE_KEY) !== this.expected) this.issue = 'changed';
    } catch {
      this.issue = 'unavailable';
    }
  }

  save(state: Readonly<ProgressionState>): void {
    try {
      const storage = this.getStorage();
      const next = JSON.stringify(state);
      // The storage event can arrive after this input or settlement.
      const current = storage.getItem(SAVE_KEY);
      if (current !== next) {
        if (current !== this.expected) {
          this.issue = 'changed';
          return;
        }
        if (this.needsRecovery && current !== null) {
          storage.setItem(SAVE_KEY + ':recovery', current);
        }
        storage.setItem(SAVE_KEY, next);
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
