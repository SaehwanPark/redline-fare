import type { Page } from 'playwright';
import { storedLap } from '../../src/circuit-store';
import type { Controls } from './inputs';

// Fail only the next course and AI requests, before any response reaches
// Chrome. The retry must use the unmodified site and the original fetch.
export async function interruptLoads(page: Page) {
  await page.evaluate(() => {
    const fetch = window.fetch.bind(window);
    let course = false;
    window.fetch = async (url, init) => {
      const path = String(url);
      if (!course && path.endsWith('/gp.json')) {
        course = true;
        throw new TypeError('Test course offline');
      }
      if (path.includes('/ghosts/')) {
        window.fetch = fetch;
        throw new TypeError('Test ghost offline');
      }
      return fetch(url, init);
    };
  });
}

export async function quota(page: Page, key: string, mode: 'primary' | 'backup' | 'both') {
  await page.evaluate(
    ({ key, mode }) => {
      const set = Storage.prototype.setItem;
      const put = IDBObjectStore.prototype.put;
      if (mode !== 'backup')
        Storage.prototype.setItem = function (k, v) {
          if (k === key) throw new DOMException('Test quota', 'QuotaExceededError');
          return set.call(this, k, v);
        };
      if (mode !== 'primary')
        IDBObjectStore.prototype.put = function (v, k) {
          if (this.name === 'laps' && k === key)
            throw new DOMException('Test quota', 'QuotaExceededError');
          return put.call(this, v, k);
        };
    },
    { key, mode },
  );
}

// Reuse a real lap and change only the field under test. No replacement
// through the game's own serializer or invocation of its storage methods.
export async function fixture(
  page: Page,
  t: Controls,
  damage?: 'ghost' | 'record' | 'primary' | 'swapped',
) {
  const key = t.key;
  const lap = storedLap(damage === 'swapped' ? key.replace('evo:', 'one:') : key, t.best!);
  await page.evaluate(
    ({ key, lap, bytes, damage }) =>
      new Promise<void>((resolve, reject) => {
        const ghost = Uint8Array.from(bytes);
        if (damage === 'ghost') ghost[40] = ghost[40]! ^ 1;
        localStorage.setItem(key, damage === 'primary' ? '{' : JSON.stringify(lap));
        if (damage === 'record') lap.trace[2] = lap.trace[2]! + 0.001;
        const request = indexedDB.open('drive-lets-drive-replays');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('laps', 'readwrite');
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
          tx.objectStore('laps').put({ record: lap, ghost }, key);
          db.close();
        };
      }),
    { key, lap, bytes: Array.from(t.ghost), damage },
  );
}
