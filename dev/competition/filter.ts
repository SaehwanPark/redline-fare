import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { candidateRun } from '../art/served';
import { chromeBuild } from '../browser/production';
import { installClock } from '../browser/keyboard';
import { installDrawCounter } from '../browser/draw-calls';
import { framePeriod, navigatorFor, rest } from '../legends/browser-input';
import { sourceRevision } from '../headless/revision';
import { SETTINGS_KEY } from '../../src/settings-store';
import { installPad } from '../circuit/gamepad';
import { devices } from '../circuit/devices';
import { parseSetup } from '../../src/shared/circuit/setup';

const root = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/competition/filter';
mkdirSync(root, { recursive: true });
const key = 'drive-lets-drive:circuit:v1';
const initial = JSON.stringify(
  parseSetup({
    car: 'rr_classic',
    mode: 'Comfort',
    parts: { turbo: 1, brakes: 2, suspension: 0, tires: 0 },
  }),
);
await chromeBuild(async (browser, url, fallback) => {
  const backend = fallback ? 'webgl2' : 'webgpu';
  const rows = [];
  for (const language of ['ko', 'en'])
    for (const device of devices) {
      const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
      page.setDefaultTimeout(10000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const nav = navigatorFor(page, device);
      const pad = device === 'analog';
      const keyboard = device === 'keyboard';
      const selector = '.ct-selects label:first-child select';
      const vehicle = page.locator(selector);
      try {
        if (pad) await installPad(page);
        await page.addInitScript(installClock, framePeriod);
        await page.addInitScript(installDrawCounter, fallback);
        await page.addInitScript(
          ({ key, initial, settings, language }) => {
            localStorage.setItem(settings, JSON.stringify({ language, muted: true }));
            localStorage.setItem(key, initial);
            const set = Storage.prototype.setItem;
            Storage.prototype.setItem = function (k, v) {
              if (k === key) throw new DOMException('full', 'QuotaExceededError');
              set.call(this, k, v);
            };
          },
          { key, initial, settings: SETTINGS_KEY, language },
        );
        const proof = candidateRun(page, url);
        await page.goto(url);
        await nav.enter();
        if (pad)
          for (
            let i = 0;
            i < 8 && !(await vehicle.evaluate((el) => el === document.activeElement));
            i++
          )
            await nav.press(13);
        if (keyboard)
          for (
            let i = 0;
            i < 24 && !(await vehicle.evaluate((el) => el === document.activeElement));
            i++
          )
            await page.keyboard.press('Tab');
        for (const [i, car] of ['gt2', 'rr_classic', 'gt2'].entries()) {
          if (pad) await nav.press(i === 1 ? 14 : 15);
          else if (keyboard) {
            // Chrome groups letters typed within one second into a single search.
            if (i) await page.waitForTimeout(1100);
            await page.keyboard.type(i === 1 ? '911' : 'Flat Six GT2-R');
          } else await vehicle.selectOption(car);
          assert.equal(await vehicle.inputValue(), car);
          if (pad || keyboard)
            assert(await vehicle.evaluate((el) => el === document.activeElement));
          if (i === 1) {
            assert.equal(await page.innerText('.ct-mode [aria-pressed=true]'), 'Comfort');
            assert.equal(await page.locator('.ct-upgraded').count(), 2);
          }
        }
        await nav.launch();
        await page.locator('.ct-live [role=alert]').first().waitFor();
        await nav.pause();
        if (keyboard || pad) await page.locator('.ct-stop .ct-go:focus').waitFor();
        if (pad) {
          await nav.press(13);
          await nav.press(13);
          await nav.press(0);
        } else if (keyboard) {
          await page.keyboard.press('Tab');
          await page.keyboard.press('Tab');
          await page.keyboard.press('Enter');
        } else await page.click('.ct-stop button:nth-last-child(2)');
        await page.locator('.ct-stop').waitFor({ state: 'detached' });
        await rest(page);
        assert.equal(await page.locator('.ct-fault').count(), 0);
        await nav.pause();
        await nav.leave();
        assert.equal(await vehicle.inputValue(), 'gt2');
        assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), initial);
        assert.deepEqual(errors, []);
        rows.push({ candidate: await proof?.(), language, device, errors });
        console.log(backend, language, device);
      } catch (e) {
        console.error(
          errors,
          await page.innerText('body'),
          await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 125)),
        );
        throw e;
      } finally {
        await page.close();
      }
    }
  writeFileSync(
    root + '/' + backend + '-filter.json',
    JSON.stringify({ revision: sourceRevision(), chrome: browser.version(), backend, rows }),
  );
});
