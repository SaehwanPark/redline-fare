import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { carName } from '../../src/shared/fleet';
import { formatTime } from '../../src/shared/circuit/timing';
import { SETTINGS_KEY } from '../../src/settings-store';
import { SAVE_KEY } from '../../src/progression-store';
import { chromeBuild } from '../browser/production';
import { installDrawCounter } from '../browser/draw-calls';

import { archived, installPersonal, verifyPersonal, currentKey } from './previous';
import { productId } from '../../src/shared/storage-keys';

const dir = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/drive/61b';
mkdirSync(dir, { recursive: true });
const samples = archived(process.argv.slice(2).find((s) => !s.startsWith('--')));
const setupKey = productId + ':circuit:v1';
const quick = process.argv.includes('--quick');
const results: object[] = [];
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
  await installPersonal(page, samples);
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
        .filter({
          hasText: pass ? /^(개인 고스트|Ghost) · ON\b/ : /^(개인 최고 고스트|Personal ghost)$/,
        });
      await ghost.waitFor();
      assert.equal(await ghost.getAttribute('title'), expected);
      if (!pass)
        assert((await page.locator('.ct-ghost').getAttribute('aria-label'))?.endsWith(expected));
      const bytes = await verifyPersonal(page, row);
      await page.screenshot({ path: dir + '/restore-' + name + '.jpg', quality: 90 });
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
      results.push({
        name,
        expected,
        key,
        current: currentKey(key),
        bytes,
        time: record.time,
        ghost: await ghost.innerText(),
      });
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
