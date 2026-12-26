import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { parseLap } from '../../src/circuit-store';
import index from '../../src/data/generated/circuit-index.json';
import { hash, type Controls } from './inputs';

type Expected = Pick<Controls, 'id' | 'key' | 'ghost'> &
  (Pick<Controls, 'best'> | { time: number; splits: readonly number[]; trace: string });

export async function inspectStored(page: Page, t: Expected, localKey = t.key) {
  const raw = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? 'null'),
    localKey,
  );
  const best = parseLap(t.key, index[t.id].length, raw);
  assert(best, 'Missing best ' + t.key);
  const trace = hash(Float64Array.from(best.trace));
  if ('best' in t) assert.deepEqual(best, t.best);
  else {
    assert.equal(best.time, t.time);
    assert.deepEqual(best.splits, t.splits);
    assert.equal(trace, t.trace);
  }
  const stored = await page.evaluate(
    (key) =>
      new Promise<{ data: number[]; saved: unknown }>((resolve, reject) => {
        const request = indexedDB.open('drive-lets-drive-replays');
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
    trace,
    ghost: hash(bytes),
    bytes: bytes.length,
  };
}
