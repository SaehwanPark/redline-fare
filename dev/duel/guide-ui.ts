import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { SETTINGS_KEY } from '../../src/settings-store';
import { chromeBuild } from '../browser/production';
import { sourceRevision } from '../headless/revision';

const dir = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/duel/37';
mkdirSync(dir, { recursive: true });
await chromeBuild(async (browser, url, fallback) => {
  const backend = fallback ? 'webgl2' : 'webgpu';
  const rows = [];
  for (const language of ['ko', 'en']) {
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(10000);
    const shot = (name: string) =>
      page.screenshot({ path: `${dir}/${backend}-${language}-${name}.png` });
    try {
      await page.addInitScript(
        ({ key, language, fallback }) => {
          if (fallback) Object.defineProperty(navigator, 'gpu', { value: undefined });
          localStorage.setItem(key, JSON.stringify({ language, muted: true }));
        },
        { key: SETTINGS_KEY, language, fallback },
      );
      await page.goto(url);
      await page.waitForSelector('.title-track');
      await page.keyboard.press('c');
      await page.waitForSelector('.ct-menu');
      const fit = async (name: string) => {
        await shot(name);
        const dimensions = await page.evaluate(() => {
          const menu = document.querySelector('.ct-menu')!;
          const bounds = Array.from(menu.querySelectorAll('button,select,input')).map((el) =>
            el.getBoundingClientRect(),
          );
          const options = document.querySelector('.ct-driver-options')!;
          return [
            menu.scrollHeight - innerHeight,
            menu.scrollWidth - innerWidth,
            options.scrollWidth - options.clientWidth,
            Math.ceil(Math.max(...bounds.map((b) => b.bottom - innerHeight))),
          ];
        });
        assert(
          dimensions.every((n) => n <= 1),
          `${backend} ${language} ${name} ${dimensions}`,
        );
        return dimensions;
      };
      const choice = '.ct-guide-pace',
        check = '.guide-mode';
      assert.equal(await page.inputValue(choice), 'sport');
      await page.selectOption(choice, 'limit');
      assert.equal(await page.inputValue(check), 'compact');
      await page.selectOption(check, 'detail');
      await page.selectOption(check, 'off');
      assert(await page.isDisabled(choice));
      await page.keyboard.press('n');
      assert.equal(await page.inputValue(check), 'detail');
      assert.equal(await page.inputValue(choice), 'limit');
      const solo = await fit('solo');
      await page.click('.ct-setup > .ct-choice:first-child button:last-child');
      const drill = await fit('practice');
      await page.click('.ct-battle');
      await page.selectOption('.ct-format', 'open');
      await page.selectOption('.ct-opponent-car', 'ff_exec');
      await page.selectOption(choice, 'safe');
      const battle = await fit('battle');
      await page.click('.ct-race');
      assert.equal(await page.inputValue(choice), 'limit');
      await page.selectOption(choice, 'sport');
      const race = await fit('race');
      await page.click('.ct-disciplines button:first-of-type');
      assert.equal(await page.inputValue(choice), 'limit');
      await page.click('.ct-go');
      await page.waitForSelector('.ct-live');
      const stored = () =>
        page.evaluate(() => JSON.parse(localStorage.getItem('drive-lets-drive:circuit:v1')!));
      assert.equal((await stored()).guidePace, 'limit');
      await page.keyboard.press('n');
      await page.waitForSelector('.ct-nav[aria-pressed=false]');
      assert.equal((await stored()).guide, false);
      await page.click('.ct-nav');
      await page.waitForSelector('.ct-nav[aria-pressed=true]');
      assert.equal((await stored()).guidePace, 'limit');
      assert.equal((await stored()).guide, true);
      assert.deepEqual(errors, []);
      rows.push({
        language,
        solo,
        drill,
        battle,
        race,
        restored: (await stored()).guidePace,
        errors,
      });
      console.log(backend, language, rows.at(-1));
    } catch (error) {
      await shot('error');
      console.error(errors);
      throw error;
    } finally {
      await page.close();
    }
  }
  writeFileSync(
    `${dir}/${backend}-guide.json`,
    JSON.stringify({ revision: sourceRevision(), chrome: browser.version(), backend, rows }),
  );
});
