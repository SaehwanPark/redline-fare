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
export async function loadLegendBest(key: string, length: number) {
  const saved = backup(key, length, await access(key).catch(() => null));
  const local = readLap(key, length);
  if (!saved || (local && local.time < saved.lap.time)) return { lap: local, ghost: null };
  if (!local || local.time > saved.lap.time) writeLap(key, length, saved.lap);
  return saved;
}
export async function saveLegendBest(
  key: string,
  length: number,
  lap: Lap,
  ghost: GhostLap | null,
) {
  if (ghost && ghost.time !== lap.time) return false;
  try {
    const copy = { record: storedLap(key, lap), ghost: ghost ? encodeGhost(ghost, key) : null };
    await access(key, copy, (data) => {
      const prior = backup(key, length, data);
      return !prior || prior.lap.time > lap.time || (prior.lap.time === lap.time && !prior.ghost);
    });
    return true;
  } catch {
    return false;
  }
}
