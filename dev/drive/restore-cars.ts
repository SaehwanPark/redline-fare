import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { Page } from 'playwright';
import { carName, type CarId } from '../../src/shared/fleet';
import type { Setup } from '../../src/shared/circuit/setup';
import { formatTime, type Lap } from '../../src/shared/circuit/timing';
import { SETTINGS_KEY } from '../../src/settings-store';
import { SAVE_KEY } from '../../src/progression-store';
import { chromeBuild } from '../browser/production';
import { installDrawCounter } from '../browser/draw-calls';

interface Sample {
  id: string;
  car: CarId;
  key: string;
  record: Lap;
  bound: boolean;
  setup: Setup;
  bytes: string;
}
// Stored records from a different executable, including actual personal ghost bytes.
const dir = 'artifacts/drive/56a';
mkdirSync(dir, { recursive: true });
const samples: Sample[] = JSON.parse(
  gunzipSync(readFileSync(process.argv[2] ?? dir + '/reference/samples.json.gz')).toString(),
);
const setupKey = 'redline-fare:circuit:v1';
const quick = process.argv.includes('--quick');
const results: object[] = [];
async function install(page: Page) {
  await page.evaluate(async (samples) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('redline-fare-replays', 1);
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
await chromeBuild(async (browser, url, gl) => {
  if (quick && gl) return;
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  page.setDefaultTimeout(10000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(installDrawCounter, gl);
  await page.addInitScript(
    ({ key, en }) =>
      localStorage.setItem(key, JSON.stringify({ language: en ? 'en' : 'ko', muted: true })),
    { key: SETTINGS_KEY, en: gl },
  );
  await page.goto(url);
  await page.locator('.title-city').waitFor();
  await install(page);
  const title = async () => {
    await page.goto(url + '?seed=71');
    await page.locator('.title-city').waitFor();
  };
  try {
    for (const row of samples) {
      const { id, car, key, record, setup } = row;
      if (quick && !['ff_compact', 'gc8', 'gt2', 'evo'].includes(car)) continue;
      const pass = id !== 'gp',
        expected = carName(car);
      const name = [gl ? 'gl' : 'gpu', id, car].join('-');
      if (pass) {
        await title();
        await page.keyboard.press('h');
        await page.locator('.mp-car').selectOption(car);
        await page.locator('.mp-rule').selectOption('classic');
        await page.locator('.mp-opponent').selectOption(car);
      } else
        await page.evaluate(({ slot, s }) => localStorage.setItem(slot, JSON.stringify(s)), {
          slot: setupKey,
          s: setup,
        });
      await title();
      await page.keyboard.press(pass ? 'h' : 'c');
      const selector = pass ? '.mp-car' : '.ct-selects:not(.ct-section) label:first-child select';
      const vehicle = page.locator(selector);
      await vehicle.waitFor();
      assert.equal(await vehicle.inputValue(), car, name);
      assert.equal((await vehicle.locator('option:checked').innerText()).trim(), expected, name);
      if (pass) {
        await page.locator('.mp-rule').selectOption('classic');
        assert.equal(await page.locator('.mp-opponent').inputValue(), car);
        assert.equal(await page.locator('.mp-opponent option:checked').innerText(), expected);
        await page.locator('.mp-rule').selectOption('solo');
      } else {
        assert.equal(await page.locator('.ct-showroom').getAttribute('aria-label'), expected);
        assert.equal(await page.locator('.ct-measures').getAttribute('aria-label'), expected);
        assert(
          (await page.locator('.ct-measures').innerText()).includes(formatTime(record.time)),
          name,
        );
      }
      await page.locator(pass ? '.mp-go' : '.ct-go').click();
      const clock = page.locator(pass ? '.mp-route' : '.ct-clock');
      await clock.waitFor();
      assert.equal(await clock.getAttribute('aria-label'), expected, name);
      assert((await clock.innerText()).includes(formatTime(record.time)), name);
      const ghost = page
        .locator(pass ? '.mp-ghost' : '.ct-ghost-source')
        .filter({ hasText: /개인 (최고 )?고스트|Personal ghost|Ghost · ON/ });
      await ghost.waitFor();
      assert.equal(await ghost.getAttribute('title'), expected);
      if (!pass)
        assert((await page.locator('.ct-ghost').getAttribute('aria-label'))?.endsWith(expected));
      await page.keyboard.press('Escape');
      const pause = page.locator(pass ? '.mp-stop' : '.ct-stop');
      await pause.waitFor();
      assert((await pause.innerText()).includes(expected), name);
      const status = await page.evaluate(
        ({ key, career }) => ({
          record: JSON.parse(localStorage.getItem(key)!),
          career: localStorage.getItem(career),
          keys: Object.keys(localStorage),
          gpu: window.drawCount.webgpu > 0,
        }),
        { key, career: SAVE_KEY },
      );
      assert.deepEqual(status.record, record);
      assert.equal(status.career, null);
      assert.equal(status.gpu, !gl);
      assert(status.keys.every((s) => !s.includes(expected)));
      results.push({ name, expected, key, time: record.time, ghost: await ghost.innerText() });
      console.log(name, expected, formatTime(record.time));
    }
    assert.deepEqual(errors, []);
  } catch (error) {
    await page.screenshot({ path: dir + '/restore-failure.jpg' });
    throw error;
  } finally {
    await page.close();
  }
});
if (!quick) {
  assert.equal(results.length, samples.length * 2);
  writeFileSync(dir + '/restore.json.gz', gzipSync(JSON.stringify(results)));
}
