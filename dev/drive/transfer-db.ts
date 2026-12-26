import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { storageIds } from '../../src/shared/storage-keys';
import { readTrack } from '../legends/run';
import type * as ghostStore from '../../src/ghost-store';
import { lab } from './lab';
import { archived } from './previous';

declare global {
  interface Window {
    transfer: typeof ghostStore;
  }
}

const sample = archived().find((s) => s.id === 'haruna' && s.car === 'gc8')!;
const length = readTrack('haruna').length;
const site = await lab([
  {
    name: 'transfer-db',
    enforce: 'pre',
    transform(src, id) {
      if (id.endsWith('/src/main.ts'))
        return "import * as transfer from './ghost-store';window.transfer=transfer;\n" + src;
    },
  },
]);
try {
  const page = await site.open(false, false);
  // tsx inserts a display-name helper in nested functions serialized to the page.
  await page.evaluate('globalThis.__name = (fn) => fn');
  const result = await page.evaluate(
    async ({ sample, length, ids }) => {
      const [current, old, first] = ids;
      const tail = sample.key.slice(old.length);
      const key = current + tail;
      const time = JSON.stringify(sample.record);
      const bytes = Uint8Array.from(atob(sample.bytes), (c) => c.charCodeAt(0));
      const good = { record: sample.record, ghost: bytes };
      const damaged = { record: sample.record, ghost: bytes.slice() };
      damaged.ghost[0] = bytes[0]! ^ 1;
      const dbName = (id: string) => id + '-replays';
      async function access(id: string, k: string, value?: typeof good) {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const op = indexedDB.open(dbName(id), 1);
          op.onupgradeneeded = () => op.result.createObjectStore('laps');
          op.onsuccess = () => resolve(op.result);
          op.onerror = () => reject(op.error);
        });
        try {
          return await new Promise<typeof good | undefined>((resolve, reject) => {
            const tx = db.transaction('laps', value ? 'readwrite' : 'readonly');
            const store = tx.objectStore('laps');
            if (value) store.put(value, k);
            const op = store.get(k);
            tx.oncomplete = () => resolve(op.result);
            tx.onabort = () => reject(tx.error);
          });
        } finally {
          db.close();
        }
      }
      async function check(id: string, k: string, expected = good) {
        const v = await access(id, k);
        if (
          !v ||
          JSON.stringify(v.record) !== time ||
          v.ghost.length !== bytes.length ||
          !expected.ghost.every((n, i) => n === v.ghost[i])
        )
          throw Error('Unexpected data ' + id + ' / ' + k);
      }
      async function empty() {
        for (const id of ids) {
          localStorage.removeItem(id + tail);
          sessionStorage.removeItem(id + tail);
          await new Promise<void>((resolve, reject) => {
            const op = indexedDB.deleteDatabase(dbName(id));
            op.onsuccess = () => resolve();
            op.onerror = () => reject(op.error);
            op.onblocked = () => reject(Error('Unclosed database'));
          });
        }
      }
      const verified: string[] = [];
      for (const mode of [
        'clean',
        'old-key',
        'old-database',
        'first',
        'quota',
        'abort',
        'no-list',
        'repair',
        'pending',
        'physics',
        'spec',
        'corrupt',
      ]) {
        await empty();
        if (mode === 'clean') {
          await window.transfer.loadBoundBest(key, length);
          if ((await indexedDB.databases()).some((db) => db.name !== dbName(current)))
            throw Error('Empty archive created');
          verified.push(mode);
          continue;
        }
        const id = mode === 'first' ? first : mode === 'old-key' ? current : old;
        const src = mode === 'old-database' ? key : mode === 'first' ? first + tail : sample.key;
        const pending = JSON.stringify({ record: sample.record, data: atob(sample.bytes) });
        if (mode === 'pending') sessionStorage.setItem(src, pending);
        else await access(id, src, mode === 'corrupt' ? damaged : good);
        if (mode === 'repair') await access(current, key, damaged);
        if (mode === 'physics' || mode === 'spec') {
          const wrong =
            mode === 'physics'
              ? key.replace(':Sport:5:', ':Sport:4:')
              : key.replace(':stock:1:', ':stock:2:');
          if (wrong === key) throw Error('Sample changed');
          const wrongSrc = old + wrong.slice(current.length);
          await access(old, wrongSrc, good);
          localStorage.setItem(wrongSrc, time);
          const result = await window.transfer.loadBoundBest(wrong, length);
          if (
            result.lap ||
            result.ghost ||
            (await access(current, wrong)) ||
            localStorage.getItem(wrong)
          )
            throw Error('Foreign record accepted');
          await check(old, wrongSrc);
          verified.push(mode);
          continue;
        }
        if (mode !== 'pending') localStorage.setItem(src, time);
        const put = IDBObjectStore.prototype.put;
        const list = indexedDB.databases;
        let blocked = 0;
        const fault = mode === 'abort' || mode === 'quota';
        try {
          if (mode === 'no-list')
            indexedDB.databases = async () => {
              throw new DOMException('Denied', 'SecurityError');
            };
          if (fault)
            IDBObjectStore.prototype.put = function (
              this: IDBObjectStore,
              value: unknown,
              k?: IDBValidKey,
            ) {
              if (this.transaction.db.name === dbName(current)) {
                blocked++;
                if (mode === 'quota') throw new DOMException('Full', 'QuotaExceededError');
                const request = put.call(this, value, k);
                this.transaction.abort();
                return request;
              }
              return put.call(this, value, k);
            };
          const playback = await window.transfer.loadBoundBest(key, length);
          if (
            playback.lap?.time !== sample.record.time ||
            (mode === 'corrupt' ? !!playback.ghost : playback.ghost?.time !== sample.record.time)
          )
            throw Error('Playback ' + mode);
        } finally {
          IDBObjectStore.prototype.put = put;
          indexedDB.databases = list;
        }
        if (fault && (blocked !== 1 || (await access(current, key))))
          throw Error('Unverified failure ' + mode);
        const replay = await window.transfer.loadBoundBest(key, length);
        if (mode === 'corrupt') {
          if (replay.ghost || (await access(current, key))) throw Error('Corruption propagated');
          await check(id, src, damaged);
        } else {
          if (replay.ghost?.time !== sample.record.time || localStorage.getItem(key) !== time)
            throw Error('Retry ' + mode);
          await check(current, mode === 'repair' ? key + ':repair' : key);
          if (mode === 'repair') await check(current, key, damaged);
          if (mode === 'pending') {
            if (sessionStorage.getItem(src) !== pending) throw Error('Pending original lost');
          } else {
            await check(id, src);
            if (localStorage.getItem(src) !== time) throw Error('Original time lost');
          }
        }
        verified.push(mode);
      }
      return { verified, bytes: bytes.length, time: sample.record.time };
    },
    { sample, length, ids: storageIds },
  );
  assert.equal(result.verified.length, 12);
  const dir = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/drive/61b';
  mkdirSync(dir, { recursive: true });
  writeFileSync(dir + '/database.json', JSON.stringify(result, null, 2) + '\n');
  console.log(result);
} finally {
  await site.close();
}
