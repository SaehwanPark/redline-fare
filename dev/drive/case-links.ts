import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { chromeBuild } from '../browser/production';
import { installDrawCounter } from '../browser/draw-calls';
import { SETTINGS_KEY } from '../../src/settings-store';
import { MOUNTAIN_SELECTION_KEY } from '../../src/mountain-selection';
import { fleet } from '../../src/shared/fleet';
import { trophyRoutes } from '../../src/shared/trophies';
const dir = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/drive/59a';
mkdirSync(dir, { recursive: true });
const current = 'drive-lets-drive:circuit:v1';
const previous = JSON.stringify({
  group: 'sports',
  filter: 'sports',
  sport: 'ae86',
  practice: 1,
  id: 'north',
  live: true,
  attack: false,
});
const mountain = JSON.stringify({ car: 'gt3', filter: 'legends', opponent: 'evo' });
const quick = process.argv.includes('--quick');
const rows: object[] = [];
await chromeBuild(async (browser, url, gl) => {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const errors: string[] = [];
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(installDrawCounter, gl);
  await page.addInitScript(
    (data) => {
      for (const [key, value] of Object.entries(data)) localStorage.setItem(key, value);
    },
    {
      [SETTINGS_KEY]: JSON.stringify({ muted: true, language: gl ? 'en' : 'ko' }),
      [current]: previous,
      [MOUNTAIN_SELECTION_KEY]: mountain,
    },
  );
  try {
    await page.goto(url + '?seed=71');
    await page.locator('.title-trophies').waitFor();
    await page.keyboard.press('b');
    await page.locator('.tc-detail').waitFor();
    assert.equal(await page.locator('[data-pick]').count(), 90);
    for (const [i, route] of trophyRoutes.entries()) {
      const pass = i >= 3;
      for (const car of quick ? ['ff_compact', 'evo', 'gc8'] : fleet) {
        const target = '[data-pick="' + car + ':' + route + '"]';
        await page.locator(target).click();
        await page.locator('.tc-go').click();
        await page.locator(pass ? '.mp-go' : '.ct-go').waitFor();
        const choice = await page.evaluate((pass) => {
          const root = document.querySelector(pass ? '.mp-menu' : '.ct-menu')!;
          const active = Array.from(
            root.querySelectorAll(pass ? 'fieldset .mp-tabs button' : '.ct-routes button'),
          ).findIndex((b) => b.getAttribute('aria-pressed') === 'true');
          return {
            car: root.querySelector<HTMLSelectElement>(
              pass ? '.mp-car' : '.ct-selects:not(.ct-section) label:first-child select',
            )!.value,
            active,
            full: pass
              ? root.querySelector<HTMLSelectElement>('.mp-rule')!.value === 'solo' &&
                root.querySelector<HTMLSelectElement>('.mp-mode')!.value === 'full'
              : root
                  .querySelector('.ct-setup > .ct-choice button')
                  ?.getAttribute('aria-pressed') === 'true' && !root.querySelector('.ct-section'),
          };
        }, pass);
        assert.deepEqual(choice, { car, active: pass ? i - 3 : i, full: true });
        await page.keyboard.press('Escape');
        await page.locator(target + '[aria-current=true]:focus').waitFor();
        assert.equal(await page.locator(target).getAttribute('data-owned'), 'false');
        assert.deepEqual(
          await page.evaluate(
            ([a, b]) => [localStorage.getItem(a!), localStorage.getItem(b!)],
            [current, MOUNTAIN_SELECTION_KEY],
          ),
          [previous, mountain],
        );
        rows.push({ gl, route, ...choice, returned: true });
      }
      console.log(gl, route, rows.length);
    }
    await page.keyboard.press('Escape');
    await page.locator('.title-trophies:focus').waitFor();
    assert.deepEqual(errors, []);
  } catch (e) {
    await page.screenshot({ path: dir + '/entry-error.jpg' });
    throw e;
  } finally {
    await page.close();
  }
});
if (!quick) writeFileSync(dir + '/links.json.gz', gzipSync(JSON.stringify(rows)));
