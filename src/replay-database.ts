import { productId, storageIds, storageKeys } from './shared/storage-keys';
import { reportTransferIssue } from './migrate-storage';

const STORE = 'laps';
type Decision = 'put' | 'keep' | 'damaged';
type Update = { value: unknown; decide: (prior: unknown) => Decision };

// Never open a historical database for writing. In particular, probing a
// missing name must not create an empty legacy database on a clean profile.
function access(id: string, key: string, update?: Update): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const name = id + '-replays';
    const current = id === productId;
    const req = current ? indexedDB.open(name, 1) : indexedDB.open(name);
    let cancelled = false;
    req.onupgradeneeded = () => {
      if (!current || cancelled) {
        req.transaction!.abort();
        return;
      }
      req.result.createObjectStore(STORE);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => {
      cancelled = true;
      reject(Error('Replay database blocked'));
    };
    req.onsuccess = () => {
      const db = req.result;
      try {
        if (cancelled) return;
        if (update && !current) throw Error('Read-only replay archive');
        const tx = db.transaction(STORE, update ? 'readwrite' : 'readonly');
        const store = tx.objectStore(STORE);
        const read = store.get(key);
        let decision: Decision = 'keep';
        if (update)
          read.onsuccess = () => {
            try {
              decision = update.decide(read.result);
              if (decision === 'put') store.put(update.value, key);
            } catch {
              tx.abort();
            }
          };
        tx.oncomplete = () => resolve(update ? decision : read.result);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

function matches(data: unknown, copy: unknown): boolean {
  if (data instanceof Uint8Array)
    return (
      copy instanceof Uint8Array &&
      copy.length === data.length &&
      data.every((n, i) => copy[i] === n)
    );
  if (data && typeof data === 'object' && 'record' in data && 'ghost' in data)
    return (
      !!copy &&
      typeof copy === 'object' &&
      'record' in copy &&
      'ghost' in copy &&
      JSON.stringify(data.record) === JSON.stringify(copy.record) &&
      matches(data.ghost, copy.ghost)
    );
  return data === copy;
}

async function available() {
  try {
    return new Set((await indexedDB.databases()).map((info) => info.name));
  } catch {
    // Listing databases can be disallowed even when an existing DB opens.
    return null;
  }
}

async function read(id: string, key: string) {
  try {
    return await access(id, key);
  } catch {
    return undefined;
  }
}

// A move can be interrupted between the local time and its replay. Resolve
// the actual playback key on demand, including partially renamed databases.
// Only copy a validated payload and never re-encode a historical trace.
export async function loadReplay<T>(key: string, parse: (row: unknown) => T | null) {
  let dest: string | undefined;
  for (const k of [key, key + ':repair']) {
    const data = await read(productId, k);
    if (data === undefined) dest ??= k;
    else {
      const valid = parse(data);
      if (valid !== null) return valid;
    }
  }
  const names = await available();
  const keys = storageKeys(key);
  for (const [i, id] of storageIds.entries()) {
    if (names && !names.has(id + '-replays')) continue;
    const lookup = i === 0 ? keys.slice(1) : [keys[i]!, key];
    for (const source of lookup) {
      const data = await read(id, source);
      if (data === undefined) continue;
      const value = parse(data);
      if (value === null) continue;
      if (dest) {
        try {
          const status = await access(productId, dest, {
            value: data,
            decide: (prior) => (prior === undefined ? 'put' : 'keep'),
          });
          const copy = await access(productId, dest);
          if (matches(data, copy)) return value;
          if (status === 'keep') {
            const live = parse(copy);
            if (live !== null) return live;
          }
        } catch {
          // A quota error cannot prevent playback of the original.
        }
      }
      reportTransferIssue();
      return value;
    }
  }
  return null;
}

// Compare and put within one transaction, so a later finish in another
// tab cannot displace a faster backup. Keep corrupt originals for recovery.
export async function storeReplay(key: string, value: unknown, decide: Update['decide']) {
  for (const dest of [key, key + ':repair']) {
    const status = await access(productId, dest, {
      value,
      decide: (prior) => (prior === undefined ? 'put' : decide(prior)),
    });
    if (status === 'keep') return true;
    if (status === 'put') return matches(value, await access(productId, dest));
  }
  reportTransferIssue();
  return false;
}
