import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { chromeBuild } from '../browser/production';
import { installDrawCounter } from '../browser/draw-calls';
import { installPad } from '../circuit/gamepad';
import { SETTINGS_KEY } from '../../src/settings-store';
import { TrophyStore, trophyPrefix } from '../../src/trophy-store';
import { readCollection } from '../../src/shared/trophies';
import { formatTime } from '../../src/shared/circuit/timing';
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/drive/59a';
mkdirSync(dir, { recursive: true });
const items = readCollection(
  JSON.parse(gunzipSync(readFileSync('docs/data/drive/58b/earn-gpu.json.gz')).toString()).saved
    .items,
);
assert(items);
const data = new Map<string, string>();
const store = new TrophyStore(
  () => ({
    getItem: (key) => data.get(key) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
  }),
  async (work) => work(),
);
assert(await store.merge(items));
const stored = [...data];
const rows: object[] = [];
const sync = process.argv.includes('--sync');
declare global {
  interface Window {
    caseReads: number;
    caseWrites: number;
  }
}
await chromeBuild(async (browser, url, gl) => {
  if (sync) {
    const context = await browser.newContext({ viewport: { width: 800, height: 500 } });
    const peer = await context.newPage();
    await peer.goto(url + 'ASSETS_LICENSE.md');
    const page = await context.newPage();
    await page.addInitScript(installDrawCounter, gl);
    await page.goto(url + '?seed=71');
    await page.locator('.title-trophies').click();
    const focused = page.locator('[data-pick="evo:up"]');
    await focused.click();
    await page.evaluate((prefix) => {
      const get = Storage.prototype.getItem;
      window.caseReads = window.caseWrites = 0;
      window.addEventListener('storage', (e) => {
        if (e.key?.startsWith(prefix)) window.caseWrites++;
      });
      Storage.prototype.getItem = function (key) {
        if (key.startsWith(prefix)) window.caseReads++;
        return get.call(this, key);
      };
    }, trophyPrefix);
    await peer.evaluate((entries) => {
      for (const [key, value] of entries) localStorage.setItem(key, value);
    }, stored);
    await page.waitForFunction(
      () =>
        document.querySelectorAll('[data-pick][data-owned=true]').length === 90 &&
        window.caseWrites === 90,
    );
    assert.equal(await page.locator('[data-pick]:focus').getAttribute('data-pick'), 'evo:up');
    assert.equal(await page.locator('.title-trophies strong').textContent(), '90/90');
    const reads = await page.evaluate(() => window.caseReads);
    assert(reads >= 90 && reads < 90 * 90);
    console.log(gl, reads, 'reads on 90 updates');
    rows.push({ gl, reads });
    await context.close();
    return;
  }
  for (const en of [false, true]) {
    for (const kind of ['keyboard', 'pad', 'mouse']) {
      const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
      page.setDefaultTimeout(5000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.addInitScript(installDrawCounter, gl);
      await page.addInitScript(
        ({ key, language }) => localStorage.setItem(key, JSON.stringify({ language, muted: true })),
        { key: SETTINGS_KEY, language: en ? 'en' : 'ko' },
      );
      const pad = kind === 'pad' ? await installPad(page) : null;
      const name = [gl ? 'gl' : 'gpu', en ? 'en' : 'ko', kind].join('-');
      const activate = async (selector: string, key: string, button: number) => {
        if (pad) await pad.tap(button);
        else if (kind === 'mouse') await page.locator(selector).click();
        else await page.keyboard.press(key);
      };
      const focused = async (selector: string) => {
        await page.locator(selector + ':focus').waitFor();
      };
      try {
        await page.goto(url + '?seed=71');
        let prev = 0;
        for (const count of [0, 1, 89, 90]) {
          await page.locator('.title-trophies').waitFor();
          if (count) {
            await page.evaluate(
              (entries) => {
                for (const [key, value] of entries) localStorage.setItem(key, value);
              },
              stored.slice(prev, count),
            );
            await page.reload();
            await page.locator('.title-trophies').waitFor();
          }
          prev = count;
          if (count === 89) {
            await page.locator('.title-city').click();
            await page.locator('.title-drive').waitFor();
          }
          const title = await page.locator('.title-trophies strong').textContent();
          assert.equal(title, count + '/90');
          const before = await page.evaluate(() =>
            performance
              .getEntriesByType('resource')
              .map((r) => r.name)
              .filter((n) => n.endsWith('.webp')),
          );
          assert(
            !before.some((n) => /\/(sports|legends|cars)\.webp$/.test(n)),
            JSON.stringify(before),
          );
          await activate('.title-trophies', 'b', 4);
          const first = '[data-pick="ff_compact:gp"]';
          await focused(first);
          assert.equal(await page.locator('[data-owned=true][data-pick]').count(), count);
          const peak = await page.locator('.tc-detail').innerText();
          if (count) assert(peak.includes(formatTime(items[0]!.firstSeconds)));
          else assert.equal(await page.locator('.tc-detail dl').count(), 0);
          const move = async (sel: string, key: string, id: number) => {
            await activate(sel, key, id);
            await focused(sel);
          };
          await move('[data-pick="ff_compact:north"]', 'ArrowRight', 15);
          await move('[data-pick="ff_exec:north"]', 'ArrowDown', 13);
          if (kind === 'mouse') {
            await page.locator('.tc-courses').selectOption('up');
            const up: number = items.slice(0, count).filter((r) => r.route === 'up').length;
            assert.equal(await page.locator('.tc-count').innerText(), up + ' / 18');
            await page.locator('.tc-cars').selectOption('evo');
            assert.equal(
              await page.locator('.tc-count').innerText(),
              Number(count === 90) + ' / 1',
            );
            await page.locator('.tc-courses').selectOption('');
            assert.equal(
              await page.locator('.tc-count').innerText(),
              items.slice(0, count).filter((r) => r.car === 'evo').length + ' / 5',
            );
            await page.locator('.tc-courses').selectOption('up');
            await page.locator('[data-pick="evo:up"]').click();
          }
          const selected = await page
            .locator('[data-pick][aria-current]')
            .getAttribute('data-pick');
          const dim = await page.locator('.tc-detail').evaluate((e) => ({
            height: e.clientHeight,
            scroll: e.scrollHeight,
            width: e.clientWidth,
            scrollX: e.scrollWidth,
            visible: e.querySelector('.tc-go')!.getBoundingClientRect().bottom < innerHeight,
          }));
          assert(
            dim.height >= dim.scroll - 1 && dim.width >= dim.scrollX && dim.visible,
            name + JSON.stringify(dim),
          );
          if (count === 90 || count === 89 || kind === 'keyboard')
            await page.screenshot({ path: dir + '/' + name + '-' + count + '.jpg', quality: 93 });
          if (count === 89) {
            if (kind !== 'mouse') await move('.tc-go', 'Enter', 0);
            await activate('.tc-go', 'Enter', 0);
            const pass = kind === 'mouse';
            await page.locator(pass ? '.mp-menu' : '.ct-menu').waitFor();
            await activate(
              pass ? '.mp-tabs:has(.mp-go) button:first-child' : '.ct-back',
              'Escape',
              1,
            );
            await focused('[data-pick="' + selected + '"]');
            if (pass) assert.equal(await page.locator('[data-pick]').count(), 1);
          }
          await activate('.trophy-case .menu-close', 'Escape', 1);
          await page.locator('.trophy-case').waitFor({ state: 'detached' });
          await focused('.title-trophies');
          if (count === 89) await page.locator('.title-drive').waitFor();
          rows.push({ gl, en, kind, count, title, selected, dim });
        }
        assert.deepEqual(errors, []);
        console.log(name, 'OK');
      } catch (e) {
        await page.screenshot({ path: dir + '/control-error.jpg' });
        console.error(
          name,
          errors,
          await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 180)),
        );
        throw e;
      } finally {
        await page.close();
      }
    }
  }
});
writeFileSync(dir + (sync ? '/sync.json.gz' : '/controls.json.gz'), gzipSync(JSON.stringify(rows)));
