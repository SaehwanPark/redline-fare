type BrowserStorage = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>;

// Move each slot independently so interrupted upgrades can resume. Keep the
// original readable if the browser has no room for a second copy.
export function readStoredValue(storage: BrowserStorage, key: string): string | null {
  const current = storage.getItem(key);
  if (current !== null) return current;
  const oldKey = key.replace(/^redline-fare:/, 'philly-fare:');
  const original = storage.getItem(oldKey);
  if (original === null) return null;
  try {
    storage.setItem(key, original);
    if (storage.getItem(oldKey) === original) storage.removeItem?.(oldKey);
  } catch {
    // Read-only storage can still provide this session's data.
  }
  return original;
}
