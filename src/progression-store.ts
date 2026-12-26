import { productId } from './shared/storage-keys';
import { findStored, jsonValidator, putVerified } from './migrate-storage';
import type { SaveIssue } from './shared/phase2-types';
import {
  createInitialProgression,
  parseProgressionState,
  passExam,
  type ProgressionState,
} from './shared/progression';

export const SAVE_KEY = productId + ':progression:v1';
export const PREVIOUS_SAVE_KEY = SAVE_KEY + ':previous';
type SaveStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const valid = jsonValidator((v) => !!parseProgressionState(v));
const anyBytes = () => true;
function original(storage: SaveStorage) {
  const slot = findStored(storage, SAVE_KEY, valid, false);
  return slot.raw ?? slot.damaged;
}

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
      const previous = findStored(this.getStorage(), PREVIOUS_SAVE_KEY, valid).raw;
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
      const { raw, damaged, temporary } = findStored(storage, SAVE_KEY, valid);
      this.expected = raw ?? damaged;
      this.needsRecovery = raw === null && damaged !== null;
      if (temporary) this.issue = 'unavailable';
      // Preserve diagnostic bytes, even if they are intentionally unparseable.
      try {
        findStored(storage, PREVIOUS_SAVE_KEY, valid);
        findStored(storage, SAVE_KEY + ':recovery', anyBytes);
      } catch {
        this.issue = 'unavailable';
      }
      if (raw !== null) return parseProgressionState(JSON.parse(raw))!;
    } catch {
      this.issue = 'unavailable';
    }
    return createInitialProgression();
  }

  checkForChange(): void {
    try {
      if (original(this.getStorage()) !== this.expected) this.issue = 'changed';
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
      const live = findStored(storage, SAVE_KEY, valid, false);
      const current = live.raw ?? live.damaged;
      if (current !== this.expected && (restore || current !== next)) {
        this.issue = 'changed';
        return;
      }
      if (current !== next || live.temporary) {
        if (!live.key) throw Error('Save and repair slots are both damaged');
        let copyKey: string | null = null;
        if (this.needsRecovery) {
          const recovery = SAVE_KEY + ':recovery';
          // Never evict a prior recovery. Only an explicitly confirmed restore
          // can reuse a damaged primary, after verifying its preserved bytes.
          if (storage.getItem(recovery) === null) copyKey = recovery;
        } else if (restore && current !== null && current !== next) {
          copyKey = findStored(storage, PREVIOUS_SAVE_KEY, valid, false).key;
          if (!copyKey) throw Error('No available restore point');
        }
        const previous = copyKey ? storage.getItem(copyKey) : null;
        let copied = false;
        let applied = false;
        try {
          if (copyKey && current !== null) {
            putVerified(storage, copyKey, current);
            copied = true;
          }
          if (original(storage) !== current) {
            this.issue = 'changed';
            return;
          }
          const replace =
            restore && this.needsRecovery && copied && storage.getItem(SAVE_KEY) === current;
          putVerified(storage, replace ? SAVE_KEY : live.key, next);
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
