import { productId, storageKeys } from './shared/storage-keys';

type Port = Pick<Storage, 'getItem' | 'setItem'>;
export type Validator = (raw: string) => boolean;
export interface Slot {
  /** A valid value, even if this origin has no room for a second copy. */
  raw: string | null;
  /** Writable destination in the new namespace, never a historical key. */
  key: string | null;
  damaged: string | null;
  temporary: boolean;
}

// Only shown for this page load. A reload retries individual copies.
export let transferIssue = false;
export function reportTransferIssue() {
  transferIssue = true;
}
export function jsonValidator(test: (data: unknown) => boolean): Validator {
  return (raw) => {
    try {
      return test(JSON.parse(raw));
    } catch {
      return false;
    }
  };
}

export function putVerified(port: Port, key: string, value: string) {
  port.setItem(key, value);
  if (port.getItem(key) !== value) throw Error('Storage did not retain the value');
}

// A repair slot is only used when the primary is unreadable. A valid
// current copy always wins, even if two old apps have also written data.
export function findStored(port: Port, key: string, valid: Validator, copy = true): Slot {
  let target: string | null = null;
  let damaged: string | null = null;
  let unreadableArchive = false;
  for (const name of storageKeys(key)) {
    for (const source of [name, name + ':repair']) {
      const raw = port.getItem(source) ?? null;
      if (raw === null) {
        if (name === key) target ??= source;
        continue;
      }
      if (!valid(raw)) {
        damaged ??= raw;
        if (name !== key) unreadableArchive = true;
        continue;
      }
      if (name === key) return { raw, key: source, damaged, temporary: false };
      if (damaged !== null) reportTransferIssue();
      if (copy && target) {
        try {
          // Another tab might have saved after the probe. Re-read its
          // result without initiating another copy or replacing its work.
          if (port.getItem(source) !== raw || port.getItem(target) !== null)
            return findStored(port, key, valid, false);
          putVerified(port, target, raw);
          return { raw, key: target, damaged, temporary: false };
        } catch {
          reportTransferIssue();
          return findStored(port, key, valid, false);
        }
      }
      if (!target) reportTransferIssue();
      return { raw, key: target, damaged, temporary: true };
    }
  }
  if (unreadableArchive) reportTransferIssue();
  return { raw: null, key: target, damaged, temporary: false };
}

export function saveValue(port: Port, key: string, value: string, valid: Validator) {
  if (!key.startsWith(productId + ':')) return putVerified(port, key, value);
  const target = findStored(port, key, valid, false).key;
  if (!target) {
    reportTransferIssue();
    throw Error('Both local copies are unreadable');
  }
  putVerified(port, target, value);
}
