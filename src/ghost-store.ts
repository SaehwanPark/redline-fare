import { parseLap, readLap, storedLap, writeLap } from './circuit-store';
import type { Lap } from './shared/circuit/timing';
import { encodeGhost, decodeGhost, type GhostLap } from './shared/circuit/ghost';

// Never compete with the career save or fastest times for localStorage quota.
const STORE = 'laps';
async function access(
  key: string,
  data?: unknown,
  replace?: (prior: unknown) => boolean,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('redline-fare-replays', 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Replay database blocked'));
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction(STORE, data ? 'readwrite' : 'readonly');
        const store = tx.objectStore(STORE);
        const op = data && !replace ? store.put(data, key) : store.get(key);
        // Compare and update inside the same transaction. A late write from
        // another tab may not replace a faster backup with a slower ghost.
        if (replace)
          op.onsuccess = () => {
            if (!replace(op.result)) return;
            try {
              store.put(data, key);
            } catch {
              tx.abort();
            }
          };
        tx.oncomplete = () => resolve(op.result);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}
export async function loadGhost(key: string, time: number) {
  try {
    return decodeGhost(await access(key), time);
  } catch {
    return null;
  }
}
export async function saveGhost(key: string, lap: GhostLap) {
  try {
    await access(key, encodeGhost(lap));
    return true;
  } catch {
    return false;
  }
}

// New setups keep a second checked copy of the split and distance trace
// alongside the personal samples. The static AI never enters this store.
function backup(key: string, length: number, data: unknown) {
  if (!data || typeof data !== 'object' || !('record' in data)) return null;
  const lap = parseLap(key, length, data.record);
  if (!lap) return null;
  const ghost = 'ghost' in data ? decodeGhost(data.ghost, lap.time, key) : null;
  return { lap, ghost };
}
// A reload can interrupt indexedDB.open after the finishing tick. Keep only
// the outstanding mountain write in this tab. Never consume career quota.
function pendingCopy(key: string, length: number) {
  if (!key.startsWith('redline-fare:mountain:')) return null;
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (typeof value?.data !== 'string' || value.data.length > 700000) return null;
    const bytes = Uint8Array.from(value.data, (c: string) => c.charCodeAt(0));
    const saved = backup(key, length, { record: value.record, ghost: bytes });
    return saved?.ghost ? saved : null;
  } catch {
    return null;
  }
}
function stageCopy(key: string, record: Lap, bytes: Uint8Array | null) {
  if (!bytes || !key.startsWith('redline-fare:mountain:')) return null;
  try {
    let data = '';
    for (let i = 0; i < bytes.length; i += 8192)
      data += String.fromCharCode(...bytes.subarray(i, i + 8192));
    const value = JSON.stringify({ record, data });
    sessionStorage.setItem(key, value);
    return value;
  } catch {
    return null;
  }
}
export async function loadBoundBest(key: string, length: number) {
  let saved = backup(key, length, await access(key).catch(() => null));
  const local = readLap(key, length);
  const pending = pendingCopy(key, length);
  if (
    pending &&
    (!local || pending.lap.time <= local.time) &&
    (!saved ||
      pending.lap.time < saved.lap.time ||
      (!saved.ghost && pending.lap.time === saved.lap.time))
  ) {
    saved = pending;
    await saveBoundBest(key, length, pending.lap, pending.ghost);
  }
  if (!saved || (local && local.time < saved.lap.time)) return { lap: local, ghost: null };
  if (!local || local.time > saved.lap.time) writeLap(key, length, saved.lap);
  return saved;
}
export async function saveBoundBest(key: string, length: number, lap: Lap, ghost: GhostLap | null) {
  if (ghost && ghost.time !== lap.time) return false;
  try {
    const copy = { record: storedLap(key, lap), ghost: ghost ? encodeGhost(ghost, key) : null };
    const staged = stageCopy(key, copy.record, copy.ghost);
    await access(key, copy, (data) => {
      const prior = backup(key, length, data);
      return !prior || prior.lap.time > lap.time || (prior.lap.time === lap.time && !prior.ghost);
    });
    if (staged && sessionStorage.getItem(key) === staged) sessionStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
