import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { Page } from 'playwright';
import { parseSetup } from '../../src/shared/circuit/setup';
import { recordInputs } from '../circuit/production-record';
import { hash } from './candidate';

// Recover the old raw bytes from a deterministic control tape and match
// both hashes against the archived 1.47.1 Chrome run before installing them.
export async function priorLap() {
  const previous = JSON.parse(
    gunzipSync(readFileSync('docs/data/competition/release/solo.json.gz')).toString(),
  );
  const lap = await recordInputs('gp', 0, 'keyboard');
  const row = previous.results.roads.find(
    (r: { key: string; backend: string; device: string }) =>
      r.key === lap.key && r.backend === 'webgpu' && r.device === 'keyboard',
  );
  const ghost = Buffer.from(lap.ghost);
  const record = JSON.stringify(lap.expected);
  assert.equal(row.candidate.version, '1.47.1');
  assert.equal(hash(record), row.lapSha256);
  assert.equal(hash(ghost), row.ghostSha256);
  const setup = JSON.stringify(parseSetup({ id: 'gp', mode: 'Comfort', guidePace: 'safe' }));
  const fixture = { key: lap.key, ghost: ghost.toString('base64'), record, setup };
  async function snapshot(page: Page, insert: boolean) {
    const result = await page.evaluate(
      async ({ key, value }) => {
        const solo = 'redline-fare:circuit:v1';
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const open = indexedDB.open('redline-fare-replays', 1);
          open.onupgradeneeded = () => open.result.createObjectStore('laps');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => resolve(open.result);
        });
        try {
          const ghost = await new Promise<number[]>((resolve, reject) => {
            const tx = db.transaction('laps', value ? 'readwrite' : 'readonly');
            const store = tx.objectStore('laps');
            if (value) {
              localStorage.setItem(solo, value.setup);
              localStorage.setItem(key, value.record);
              store.add(
                Uint8Array.from(atob(value.ghost), (c) => c.charCodeAt(0)),
                key,
              );
            }
            const get = store.get(key);
            tx.onabort = () => reject(tx.error);
            tx.oncomplete = () => {
              if (get.result instanceof Uint8Array) resolve(Array.from(get.result));
              else reject(Error('Expected a saved ghost'));
            };
          });
          return { ghost, record: localStorage.getItem(key), setup: localStorage.getItem(solo) };
        } finally {
          db.close();
        }
      },
      { key: lap.key, value: insert ? fixture : null },
    );
    assert.equal(result.setup, setup);
    assert.equal(result.record, record);
    assert.deepEqual(Buffer.from(result.ghost), ghost);
    return {
      key: lap.key,
      source: row.candidate.zip,
      time: lap.expected.time,
      setup: JSON.parse(result.setup),
      lap: hash(result.record),
      ghost: hash(Buffer.from(result.ghost)),
      bytes: result.ghost.length,
    };
  }
  return snapshot;
}
