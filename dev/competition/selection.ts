import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { candidateRun } from '../art/served';
import { chromeBuild } from '../browser/production';
import { installClock, saveKey } from '../browser/keyboard';
import { installDrawCounter } from '../browser/draw-calls';
import { framePeriod, rest } from '../legends/browser-input';
import { sourceRevision } from '../headless/revision';
import { SETTINGS_KEY } from '../../src/settings-store';
import { courses } from '../../src/shared/circuit/setup';
import { legends } from '../../src/shared/circuit/legends';
import { VEHICLE_PRESET_ORDER, isVehicleId } from '../../src/shared/presets';

const root = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/selection';
mkdirSync(root, { recursive: true });
const cars = [...VEHICLE_PRESET_ORDER, ...legends];
await chromeBuild(async (browser, url, fallback) => {
  const backend = fallback ? 'webgl2' : 'webgpu';
  const page = await browser.newPage({
    viewport: { width: 800, height: 500 },
    reducedMotion: 'reduce',
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(15000);
  const rows = [];
  const wait = (s: string) => page.locator(s).waitFor();
  const click = (s: string) => page.locator(s).evaluate((e: HTMLElement) => e.click());
  const select = page.locator('.ct-selects:not(.ct-section) select').first();
  const state = () =>
    page.evaluate((keys) => keys.map((k) => localStorage.getItem(k)), [saveKey, SETTINGS_KEY]);
  try {
    await page.addInitScript(installClock, framePeriod);
    await page.addInitScript(installDrawCounter, fallback);
    await page.addInitScript(
      ({ key, language }) =>
        localStorage.setItem(
          key,
          JSON.stringify({
            language,
            muted: true,
            assists: { response: 125, stability: 75, countersteer: 55 },
          }),
        ),
      { key: SETTINGS_KEY, language: fallback ? 'en' : 'ko' },
    );
    const proof = candidateRun(page, url);
    await page.goto(url);
    await click('.title-track');
    await wait('.ct-menu');
    const before = await state();
    assert.deepEqual(
      await select
        .locator('option')
        .evaluateAll((els) => els.map((el) => el.getAttribute('value'))),
      cars,
    );
    await click('.ct-mode button:first-child');
    await click('.ct-part:first-child button:last-child');
    for (const [i, { id }] of courses.entries()) {
      await click('.ct-routes button:nth-child(' + (i + 1) + ')');
      for (const car of cars) {
        const fixed = !isVehicleId(car);
        for (const [j, mode] of ['attack', 'free', 'practice'].entries()) {
          await click('.ct-setup>.ct-choice:first-child button:nth-child(' + (j + 1) + ')');
          await select.selectOption(car);
          assert.equal(await select.inputValue(), car);
          assert.equal(await page.locator('.ct-part').count(), fixed ? 0 : 4);
          if (fixed) assert.match(await page.innerText('.ct-fixed'), /Sport/);
          else assert.equal(await page.locator('.ct-upgraded').count(), 1);
          const target = fixed && id === 'north' && j === 0;
          assert.equal(await page.locator('.ct-medals').count(), Number(target));
          assert(
            await page.evaluate(() =>
              Array.from(document.querySelectorAll('.ct-menu button,.ct-menu select')).every(
                (el) => {
                  const r = el.getBoundingClientRect();
                  return (
                    r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight
                  );
                },
              ),
            ),
          );
          await click('.ct-go');
          await wait('.ct-live');
          await rest(page);
          assert.equal(await page.locator('.ct-historic').count(), Number(target));
          assert.equal(
            await page.evaluate(() => (window.drawCount.webgpu ? 'webgpu' : 'webgl2')),
            backend,
          );
          await page.keyboard.press('p');
          await wait('.ct-stop');
          await click('.ct-stop button:last-child');
          await wait('.ct-menu');
          assert.equal(await select.inputValue(), car);
          assert.deepEqual(await state(), before);
          assert.equal(await page.locator('canvas').count(), 0);
          rows.push({ id, car, mode, target });
        }
        console.log(backend, id, car, rows.length);
      }
    }
    assert.equal(rows.length, 117);
    assert.equal(rows.filter((r) => r.target).length, 5);
    assert.deepEqual(errors, []);
    writeFileSync(
      root + '/' + backend + '-selection.json',
      JSON.stringify({
        candidate: await proof?.(),
        revision: sourceRevision(),
        chrome: browser.version(),
        backend,
        rows,
        errors,
      }),
    );
  } catch (e) {
    console.error(rows.at(-1), errors, await page.innerText('body'));
    await page.screenshot({ path: root + '/' + backend + '-error.png' });
    throw e;
  } finally {
    await page.close();
  }
});
