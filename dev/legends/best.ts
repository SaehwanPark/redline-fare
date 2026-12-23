import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { parseLap } from '../../src/circuit-store';
import index from '../../src/data/generated/circuit-index.json';
import { hash, type Controls } from './inputs';

export async function inspectStored(page: Page, t: Controls) {
  const raw = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), t.key);
  const best = parseLap(t.key, index[t.id].length, raw);
  assert(best, 'Missing best ' + t.key);
  assert.deepEqual(best, t.best);
  const stored = await page.evaluate(
    (key) =>
      new Promise<{ data: number[]; saved: unknown }>((resolve, reject) => {
        const request = indexedDB.open('redline-fare-replays');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const query = db.transaction('laps').objectStore('laps').get(key);
          query.onerror = () => reject(query.error);
          query.onsuccess = () =>
            resolve({ data: Array.from(query.result?.ghost ?? []), saved: query.result?.record });
          db.close();
        };
      }),
    t.key,
  );
  assert.deepEqual(stored.saved, raw);
  const bytes = Uint8Array.from(stored.data);
  assert.equal(hash(bytes), hash(t.ghost));
  return {
    time: best.time,
    splits: best.splits,
    trace: hash(Float64Array.from(best.trace)),
    ghost: hash(bytes),
    bytes: bytes.length,
  };
}
