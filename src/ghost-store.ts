import { encodeGhost, decodeGhost, type GhostLap } from './shared/circuit/ghost';

// Never compete with the career save or fastest times for localStorage quota.
const STORE = 'laps';
async function access(key: string, data?: Uint8Array): Promise<unknown> {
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
        const op = data ? store.put(data, key) : store.get(key);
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
