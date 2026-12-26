import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { Page } from 'playwright';
import { productId } from '../../src/shared/storage-keys';
import type { CarId } from '../../src/shared/fleet';
import type { Setup } from '../../src/shared/circuit/setup';
import type { Lap } from '../../src/shared/circuit/timing';
export interface Sample {
  id: string;
  car: CarId;
  key: string;
  record: Lap;
  bound: boolean;
  setup: Setup;
  bytes: string;
}
// Stored records from a different executable, including actual personal ghost bytes.
export function archived(file = 'docs/data/drive/61a/personal.json.gz'): Sample[] {
  return JSON.parse(gunzipSync(readFileSync(file)).toString());
}
export function currentKey(key: string) {
  return productId + key.slice(key.indexOf(':'));
}
export async function installPersonal(page: Page, samples: Sample[]) {
  await page.evaluate(async (samples) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(samples[0]!.key.split(':')[0] + '-replays', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('laps');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('laps', 'readwrite');
      for (const row of samples) {
        localStorage.setItem(row.key, JSON.stringify(row.record));
        const bytes = Uint8Array.from(atob(row.bytes), (s) => s.charCodeAt(0));
        tx.objectStore('laps').put(
          row.bound ? { record: row.record, ghost: bytes } : bytes,
          row.key,
        );
      }
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  }, samples);
}

// Re-open both persisted copies independently of the runtime codec.
export async function verifyPersonal(page: Page, row: Sample, current = currentKey(row.key)) {
  return page.evaluate(
    async ({ row, current }) => {
      const expected = Uint8Array.from(atob(row.bytes), (s) => s.charCodeAt(0));
      const time = JSON.stringify(row.record);
      for (const k of new Set([row.key, current])) {
        if (localStorage.getItem(k) !== time) throw Error('Wrong personal time ' + k);
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open(k.split(':')[0] + '-replays');
          req.onerror = () => reject(req.error);
          req.onupgradeneeded = () => req.transaction!.abort();
          req.onsuccess = () => resolve(req.result);
        });
        try {
          await new Promise<void>((resolve, reject) => {
            const tx = db.transaction('laps', 'readonly');
            const op = tx.objectStore('laps').get(k);
            tx.onabort = () => reject(tx.error);
            tx.oncomplete = () => {
              const data = op.result;
              const bytes = row.bound ? data?.ghost : data;
              if (row.bound && JSON.stringify(data?.record) !== time)
                reject(Error('Wrong bound lap ' + k));
              else if (
                !(bytes instanceof Uint8Array) ||
                bytes.length !== expected.length ||
                !expected.every((n, i) => n === bytes[i])
              )
                reject(Error('Wrong ghost bytes ' + k));
              else resolve();
            };
          });
        } finally {
          db.close();
        }
      }
      return expected.byteLength;
    },
    { row, current },
  );
}
