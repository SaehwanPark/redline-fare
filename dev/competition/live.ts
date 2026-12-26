import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { candidateRun } from '../art/served';
import { chromeBuild } from '../browser/production';
import { installClock, saveKey } from '../browser/keyboard';
import { installDrawCounter } from '../browser/draw-calls';
import { framePeriod, navigatorFor, rest } from '../legends/browser-input';
import { sourceRevision } from '../headless/revision';
import { SETTINGS_KEY } from '../../src/settings-store';
import { installPad } from '../circuit/gamepad';
import { devices } from '../circuit/devices';

const root = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/competition/28';
mkdirSync(root, { recursive: true });
await chromeBuild(async (browser, url, fallback) => {
  const backend = fallback ? 'webgl2' : 'webgpu';
  const rows = [];
  for (const language of ['ko', 'en'])
    for (const [i, device] of devices.entries()) {
      const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
      page.setDefaultTimeout(10000);
      const errors: string[] = [];
      let requests = 0;
      page.on('request', (r) => {
        if (r.url().includes('/ghosts/')) requests++;
      });
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      const nav = navigatorFor(page, device);
      const pad = device === 'analog',
        keyboard = device === 'keyboard';
      const prefix = root + '/' + [backend, language, device].join('-');
      const shot = (name: string) => page.screenshot({ path: prefix + '-' + name + '.png' });
      const saved = () =>
        page.evaluate((keys) => keys.map((k) => localStorage.getItem(k)), [saveKey, SETTINGS_KEY]);
      try {
        if (pad) await installPad(page);
        await page.addInitScript(installClock, framePeriod);
        await page.addInitScript(installDrawCounter, fallback);
        await page.addInitScript(
          ({ settings, language, i }) => {
            localStorage.setItem(settings, JSON.stringify({ language, muted: false }));
            localStorage.setItem(
              'drive-lets-drive:circuit:v1',
              JSON.stringify({
                id: ['gp', 'north', 'south'][i],
                time: language === 'en' ? 'late_night' : 'midday',
                group: language === 'en' ? 'legends' : 'road',
                legend: ['one', 'evo', 'idr'][i],
              }),
            );
          },
          { settings: SETTINGS_KEY, language, i },
        );
        const proof = candidateRun(page, url);
        await page.goto(url);
        await nav.enter();
        const before = await saved();
        const focus = async (selector: string) => {
          for (let n = 0; n < 45; n++) {
            if (await page.evaluate((s) => document.activeElement?.matches(s), selector)) return;
            if (pad) await nav.press(13);
            else await page.keyboard.press('Tab');
          }
          throw Error('Missing focus ' + selector);
        };
        if (pad) {
          await nav.press(13);
          await nav.press(13);
          await nav.press(15);
        } else if (keyboard) {
          await focus('.ct-setup>.ct-choice:first-child button:nth-child(2)');
          await page.keyboard.press('Enter');
        } else await page.click('.ct-setup>.ct-choice:first-child button:nth-child(2)');
        if (pad || keyboard) {
          await focus('.ct-live-option');
          if (pad) await nav.press(0);
          else await page.keyboard.press('Space');
        } else await page.check('.ct-live-option');
        assert(await page.isChecked('.ct-live-option'));
        assert(
          await page.evaluate(
            () => document.querySelector('.ct-go')!.getBoundingClientRect().bottom <= innerHeight,
          ),
        );
        assert(
          await page.evaluate(
            () => document.querySelector('.ct-menu')!.scrollHeight <= innerHeight,
          ),
        );
        await shot('menu');
        await nav.launch();
        assert.match(await page.innerText('.ct-clock'), /AI/);
        assert.equal(await page.locator('.ct-ghost').count(), 0);
        assert.equal(
          await page.evaluate(() => (window.drawCount.webgpu ? 'webgpu' : 'webgl2')),
          backend,
        );
        if (pad)
          await page.evaluate(() =>
            Object.assign(navigator.getGamepads()[0]!.buttons[7]!, { pressed: true, value: 1 }),
          );
        await page.evaluate((pad) => window.replayKeys(Array(95).fill(pad ? '' : 'W')), pad);
        if (pad)
          await page.evaluate(() =>
            Object.assign(navigator.getGamepads()[0]!.buttons[7]!, { pressed: false, value: 0 }),
          );
        await rest(page);
        const speed = Number(await page.innerText('.ct-speed strong'));
        assert(speed > 4);
        assert(
          await page.evaluate(() => {
            const elements = document.querySelectorAll('.ct-clock,.ct-speed,.ct-buttons button');
            return Array.from(elements).every((e) => {
              const b = e.getBoundingClientRect();
              return b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight;
            });
          }),
        );
        await shot('chase');
        if (pad) await nav.press(4);
        else if (keyboard) await page.keyboard.press('v');
        else await page.click('.ct-view');
        await rest(page);
        await shot('hood');
        assert.equal(await page.getAttribute('.ct-view', 'aria-pressed'), 'true');
        await nav.pause();
        assert(await page.evaluate(() => document.activeElement?.matches('.ct-stop .ct-go')));
        const paused = await page.innerText('.ct-speed');
        await rest(page, 30);
        assert.equal(await page.innerText('.ct-speed'), paused);
        if (pad) await nav.press(1);
        else if (keyboard) await page.keyboard.press('Escape');
        else await page.click('.ct-stop .ct-go');
        await rest(page);
        assert.equal(await page.locator('.ct-stop').count(), 0);
        if (pad) await nav.press(3);
        else if (keyboard) await page.keyboard.press('r');
        else await page.click('.ct-buttons>button:nth-last-child(2)');
        await rest(page);
        assert.equal(await page.innerText('.ct-speed strong'), '0');
        await nav.pause();
        await nav.leave();
        assert.deepEqual(await saved(), before);
        assert.deepEqual(
          await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes(':lap:'))),
          [],
        );
        const car = page.locator('.ct-selects select').first();
        await car.selectOption(language === 'en' ? 'rr_classic' : 'gt3');
        const setup = await page.evaluate(() => {
          const current = localStorage.getItem('drive-lets-drive:circuit:v1');
          Storage.prototype.setItem = () => {
            throw new DOMException('Full', 'QuotaExceededError');
          };
          return current;
        });
        await nav.launch();
        assert.equal(await page.locator('.ct-clock [role=alert]').count(), 1);
        await nav.pause();
        await nav.leave();
        assert.equal(
          await page.evaluate(() => localStorage.getItem('drive-lets-drive:circuit:v1')),
          setup,
        );
        assert.deepEqual(await saved(), before);
        assert.equal(await car.inputValue(), language === 'en' ? 'rr_classic' : 'gt3');
        assert.deepEqual(errors, []);
        assert.equal(requests, 0);
        rows.push({
          candidate: await proof?.(),
          language,
          device,
          speed,
          quota: true,
          requests,
          errors,
        });
        console.log(backend, language, device, speed);
      } catch (e) {
        console.error(errors, await page.innerText('body'));
        await shot('error');
        throw e;
      } finally {
        await page.close();
      }
    }
  writeFileSync(
    root + '/' + backend + '-live.json',
    JSON.stringify({ revision: sourceRevision(), chrome: browser.version(), backend, rows }),
  );
});
