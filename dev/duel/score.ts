import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromeBuild } from '../browser/production';
import { useLicense } from '../browser/licensed';
import { rest, waitFor, navigatorFor } from '../legends/browser-input';
import { sourceRevision } from '../headless/revision';
import { parseSetup } from '../../src/shared/circuit/setup';
import { defaultBattle } from '../../src/shared/circuit/battle';
import { battleTape } from './pad';
import { click, select, watch } from './watch';
import { audible, monitorMusic, silent, streamSample, testLevels, toCity } from './music';
import { roundChange } from './swap';

const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/duel/39';
mkdirSync(dir + '/evidence', { recursive: true });
const tape = await battleTape(parseSetup({}), { ...defaultBattle, route: 2 }, 'Pro', 1);
await chromeBuild(async (browser, url, fallback) => {
  const renderer = fallback ? 'webgl2' : 'webgpu';
  for (const mode of ['normal', 'muted', 'zero', 'failure'] as const) {
    const name = renderer + '-' + mode;
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    const requests: string[] = [],
      errors: string[] = [];
    const shot = async (k: string) =>
      page.screenshot({ path: dir + '/' + name + '-' + k + '.png' });
    page.on('request', (r) => {
      const path = new URL(r.url()).pathname;
      if (path.includes('/audio/')) requests.push(path);
    });
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    try {
      const detach = await watch(
        page,
        url,
        process.env.REDLINE_BUILD_DIR ?? 'dist',
        fallback,
        mode === 'zero' ? 0 : 0.37,
        mode === 'muted',
      );
      await useLicense(page);
      await page.addInitScript(monitorMusic, false);
      if (mode === 'failure')
        await page.route('**/audio/last-apex.ogg', (route) =>
          route.fulfill(
            fallback
              ? { status: 200, body: 'bad stream', contentType: 'audio/ogg' }
              : { status: 404 },
          ),
        );
      await page.goto(url);
      await navigatorFor(page, 'analog').enter();
      await click(page, mode === 'normal' ? '.ct-battle' : '.ct-race');
      if (mode === 'normal') await select(page, '.ct-battle-route label:first-child select', '2');
      assert.equal(requests.length, 0);
      assert.equal(
        await page.locator('.ct-music-level').inputValue(),
        mode === 'zero' ? '0' : '37',
      );
      await click(page, '.ct-go');
      await waitFor(page, '.ct-live');
      await detach();
      let details;
      if (mode === 'normal') {
        const swap = await roundChange(page, tape, shot);
        const levels = await testLevels(page, '60');
        await page.keyboard.press('p');
        await rest(page, 4);
        await shot('pause');
        await click(page, '.ct-retire');
        await rest(page, 4);
        const home = await toCity(page);
        assert.equal(home.choice, '60');
        assert(Math.abs(home.city.gain - 0.37) < 0.002);
        details = { swap, levels, home };
      } else {
        await rest(page, 24);
        if (mode === 'muted') {
          assert.equal(await page.evaluate(() => window.musicStreams.length), 0);
          assert.equal(requests.length, 0);
          await page.keyboard.press('m');
          await rest(page, 4);
          details = { unmuted: await audible(page) };
        } else if (mode === 'zero') {
          const off = await silent(page);
          assert.equal(off.url, '');
          assert.equal(off.voices, 15);
          await page.keyboard.press('p');
          await rest(page, 2);
          await select(page, '.ct-music-level', '45');
          assert(!requests.some((path) => path.endsWith('/last-apex.ogg')));
          await click(page, '.ct-stop .ct-go');
          await rest(page, 6);
          details = { off, enabled: await audible(page) };
        } else {
          await page.waitForFunction(() => !!window.musicStreams[0]?.media.error, null, {
            polling: 35,
            timeout: 5000,
          });
          await page.keyboard.press('p');
          await rest(page, 4);
          assert((await page.locator('.ct-music').innerText()).includes('음악 로드 실패'));
          await shot('failed');
          await click(page, '.ct-stop .ct-go');
          await rest(page, 8);
          await page.keyboard.press('m');
          await rest(page, 4);
          await page.keyboard.press('m');
          await page.evaluate(() => {
            Object.assign(navigator.getGamepads()[0]!.buttons[7]!, { value: 1, pressed: true });
          });
          for (let i = 0; i < 13; i++) await rest(page, 24);
          const speed = await page.evaluate(() => window.zipSession!.sim.getSnapshot().speedMs);
          const missing = await streamSample(page);
          assert(speed > 1 && missing.voices === 15 && missing.rms === 0 && missing.error);
          details = { speed, missing };
        }
      }
      assert.deepEqual(errors, []);
      assert(requests.some((p) => p.endsWith('/last-apex.ogg')));
      if (mode === 'failure')
        assert.equal(requests.filter((p) => p.endsWith('/last-apex.ogg')).length, 1);
      console.log(name, requests.length, errors);
      writeFileSync(
        dir + '/evidence/' + name + '.json',
        JSON.stringify({
          revision: sourceRevision(),
          browser: browser.version(),
          renderer,
          mode,
          requests,
          errors,
          details,
        }),
      );
    } finally {
      await page.close();
    }
  }
});
