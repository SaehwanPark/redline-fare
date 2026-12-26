import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { chromeBuild } from '../browser/production';
import { installDrawCounter } from '../browser/draw-calls';
import { installPad } from '../circuit/gamepad';
import { SETTINGS_KEY } from '../../src/settings-store';
import { SAVE_KEY } from '../../src/progression-store';
import {
  createInitialProgression,
  purchaseVehicle,
  purchaseUpgrade,
} from '../../src/shared/progression';

const folder = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/drive/55a';
mkdirSync(folder, { recursive: true });
const quick = process.argv.includes('--quick');
const results: object[] = [];
await chromeBuild(async (browser, url, gl) => {
  for (const license of ['learner', 'skills', 'issued'] as const) {
    if (quick && (gl || license !== 'learner')) continue;
    for (const device of ['keyboard', 'mouse', 'pad'] as const) {
      const name = [gl ? 'gl' : 'gpu', license, device].join('-');
      console.log(name);
      const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
      const errors: string[] = [];
      page.setDefaultTimeout(9500);
      page.on('pageerror', (e) => errors.push(e.message));
      await page.addInitScript(installDrawCounter, gl);
      const stage = {
        ...createInitialProgression('ff_compact', license === 'issued' ? 500 : 0),
        license,
      };
      await page.addInitScript(
        ({ key, stage, settings, en }) => {
          if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(stage));
          localStorage.setItem(
            settings,
            JSON.stringify({ language: en ? 'en' : 'ko', muted: true }),
          );
        },
        { key: SAVE_KEY, stage, settings: SETTINGS_KEY, en: gl },
      );
      const pad = device === 'pad' ? await installPad(page) : null;
      const mouse = device === 'mouse';
      const press = async (key: string) => page.keyboard.press(key);
      const read = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), SAVE_KEY);
      const focus: string[] = [];
      const wait = async (selector: string) => page.locator(selector).waitFor();
      const focused = async (selector: string) => {
        await wait(selector);
        const active = await page.evaluate(
          (selector) =>
            document.activeElement?.matches(selector)
              ? 'ok'
              : document.activeElement?.outerHTML.slice(0, 140),
          selector,
        );
        assert.equal(active, 'ok', name + ' expected ' + selector + ' got ' + active);
        focus.push(selector);
      };
      const activate = async (selector: string, key = 'Enter', button = 0) => {
        if (mouse) await page.locator(selector).click();
        else if (pad) await pad.tap(button);
        else await press(key);
      };
      const back = async (selector: string) => activate(selector, 'Escape', 1);
      try {
        await page.goto(url + '?seed=20261219');
        await focused('.title-city');
        if (license !== 'issued') {
          await press('f');
          await focused('.title-city');
        }
        await activate('.title-city');
        await focused('.title-drive');
        const text = await page.locator('.title-drive').innerText();
        assert.match(
          text,
          license === 'learner'
            ? /기능 시험 시작|Start skills test/
            : license === 'skills'
              ? /도로주행|Road test/
              : /운행 시작|Start shift/,
        );
        assert.equal(await page.locator('.hud-call-card').count(), 0);
        await back('.title-back');
        await focused('.title-city');
        await activate('.title-track', 'c', 2);
        await wait('.ct-go');
        await back('.ct-back');
        await focused('.title-track');
        await activate('.title-pass', 'h', 3);
        await wait('.mp-go');
        await back('.mp-tabs:has(.mp-go) button:first-child');
        await focused('.title-pass');
        if (pad) await pad.tap(13);
        else if (!mouse) await press('Tab');
        await activate('.title-center');
        await wait('.dc-grid');
        const progress = await page.locator('.dc-license').innerText();
        assert.match(
          progress,
          license === 'learner'
            ? /1 \/ 2/
            : license === 'skills'
              ? /기능 합격|Skills passed/
              : /면허 보유|Licensed/,
        );
        await activate('.dc-panel .dc-main');
        await page.locator('.dc-panel').waitFor({ state: 'hidden' });
        if (pad) await pad.tap(9);
        else await press('Escape');
        await wait('.dc-panel');
        await back('.dc-panel .dc-actions button:last-child');
        await focused('.title-center');
        for (const [i, section] of ['settings', 'backup', 'credits'].entries()) {
          const selector = '.title-links button:nth-child(' + (i + 1) + ')';
          if (pad) await pad.tap(i ? 15 : 13);
          else if (!mouse) await press('Tab');
          await activate(selector);
          await wait('#' + section + '-title');
          if (mouse) await page.locator('dialog .menu-close').click();
          else await back('');
          await focused(selector);
        }
        assert.deepEqual(await read(), stage);
        if (mouse || pad) {
          if (pad) for (let n = 0; n < 4; n++) await pad.tap(12);
          await activate('.title-city');
          await focused('.title-drive');
          if (pad) await pad.tap(13);
          await activate('.title-garage');
        } else await press('g');
        await wait('#garage-title');
        const wallet = await page.locator('.hud-garage-wallet').innerText();
        assert.equal(wallet, '$' + stage.wallet);
        if (license === 'issued') {
          const purchase = page.locator('.hud-vehicle-card').nth(1);
          if (pad) {
            await pad.tap(13);
            await pad.tap(13);
            await pad.tap(0);
          } else if (mouse) await purchase.click();
          else await purchase.press('Enter');
          const bought = purchaseVehicle(stage, 'ff_exec')!;
          assert.deepEqual(await read(), bought);
          await page.locator('.hud-upgrade-list button').first().click();
          assert.deepEqual(await read(), purchaseUpgrade(bought, 'ff_exec', 'suspension'));
          assert.equal((await read()).wallet, 210);
        }
        await back('.hud-garage-header button');
        await focused('.title-garage');
        if (pad) {
          await pad.tap(13);
          await pad.tap(13);
        } else if (!mouse) {
          await press('Tab');
          await press('Tab');
        }
        await activate('.title-links button:first-child');
        await wait('#settings-title');
        await back('.menu-close');
        await focused('.title-links button:first-child');
        await back('.title-back');
        await focused('.title-city');
        await activate('.title-city');
        await focused('.title-drive');
        await activate('.title-drive');
        if (license === 'issued') {
          await wait('.hud-call-card');
          assert.equal((await read()).wallet, 210);
        } else {
          await wait(license === 'skills' ? '[data-road=offered]' : '[data-section=launch]');
          assert.equal(await page.locator('.hud-call-card').count(), 0);
          assert.deepEqual(await read(), stage);
        }
        const calls = await page.evaluate(() => window.drawCount);
        assert((gl ? calls.webgl2 : calls.webgpu) > 0);
        assert.deepEqual(errors, []);
        results.push({ name, focus, progress, text, wallet, after: await read() });
      } catch (error) {
        await page.screenshot({ path: folder + '/' + name + '-error.jpg' });
        console.log(focus);
        throw error;
      } finally {
        await page.close();
      }
    }
  }
});
if (!quick) {
  assert.equal(results.length, 18);
  writeFileSync(folder + '/entries.json.gz', gzipSync(JSON.stringify(results)));
}
