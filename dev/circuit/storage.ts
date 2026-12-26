import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import type {} from './probe';

export async function storageFaults(page: Page) {
  const key = await page.evaluate(() =>
    Object.keys(localStorage).find((k) => k.startsWith('drive-lets-drive:lap:')),
  );
  assert(key);
  const original = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)!).time as number,
    key,
  );
  const launch = async () => {
    await page.click('.title-track');
    await page.click('.ct-go');
    await page.waitForSelector('.ct-sectors');
  };
  await page.evaluate(
    (k) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('drive-lets-drive-replays');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('laps', 'readwrite');
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
          const store = tx.objectStore('laps');
          const read = store.get(k);
          read.onsuccess = () => {
            const bytes: Uint8Array = read.result;
            bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 1;
            store.put(bytes, k);
          };
          db.close();
        };
      }),
    key,
  );
  await page.evaluate(() => {
    const read = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (key) {
      if (this.name === 'laps')
        this.transaction.addEventListener('complete', () => {
          document.body.dataset.replayRead = 'true';
        });
      return read.call(this, key);
    };
  });
  await launch();
  await page.waitForFunction(() => document.body.dataset.replayRead === 'true');
  assert.equal((await page.evaluate(() => window.circuitProbe.read())).best, original);
  assert.equal((await page.evaluate(() => window.circuitProbe.ghost())).available, false);
  await page.evaluate((k) => localStorage.removeItem(k), key);
  await page.reload();
  await page.evaluate(() => {
    const write = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'laps') throw new DOMException('Test quota', 'QuotaExceededError');
      return write.call(this, value, key);
    };
  });
  await launch();
  const lap = await page.evaluate(() => window.circuitProbe.drive(2, 5));
  assert.equal(lap.valid, 1);
  await page.waitForFunction(() =>
    /고스트 저장 불가|Ghost not saved/.test(document.querySelector('.ct-clock')!.textContent!),
  );
  assert.equal((await page.evaluate(() => window.circuitProbe.ghost())).available, true);
  assert.equal(
    await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).time, key),
    lap.time,
  );
  await page.reload();
  await launch();
  assert.equal((await page.evaluate(() => window.circuitProbe.read())).best, lap.time);
  return { corruptSkipped: true, quotaSkipped: true, bestPreserved: lap.time };
}
