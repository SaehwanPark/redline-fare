import { preview } from 'vite';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';

const server = await preview({
  build: { outDir: process.env.DRIVE_BUILD_DIR ?? 'dist' },
  preview: { host: '127.0.0.1', port: 4195 },
});
const browser = await chromium.launch({ channel: 'chrome' });
const dir = 'artifacts/mountain';
mkdirSync(dir, { recursive: true });
try {
  const rival = process.argv.includes('--rival');
  for (const en of rival ? [true] : [false, true]) {
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    page.setDefaultTimeout(12000);
    const errors: string[] = [];
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    await page.addInitScript((en) => {
      if (en) {
        localStorage.setItem('drive-lets-drive:settings:v1', JSON.stringify({ language: 'en' }));
        Object.defineProperty(navigator, 'gpu', { value: undefined });
      }
    }, en);
    const shot = (name: string) =>
      page.screenshot({ path: dir + '/duel-' + (en ? 'en' : 'ko') + '-' + name + '.png' });
    await page.goto(server.resolvedUrls!.local[0]!);
    await page.locator('.title-pass').waitFor();
    await page.keyboard.press('h');
    if (rival) {
      await page.locator('.mp-rule').selectOption('rival');
      await page.locator('.mp-car').selectOption('gc8');
      await page.locator('.mp-opponent').selectOption('evo6');
      await page.evaluate(() => {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) {
          if (k === 'drive-lets-drive:mountain-rivals:v1')
            throw new DOMException('quota', 'QuotaExceededError');
          set.call(this, k, v);
        };
      });
      await page.locator('.mp-go').press('Enter');
      await page.locator('.mp-tip').waitFor();
      await page.keyboard.press('r');
      await page.locator('.mp-verdict [role="alert"]').waitFor();
      assert.equal(await page.locator('.mp-tally b').innerText(), '0 – 1');
      await shot('dq');
      await page.keyboard.press('Escape');
      assert.match(await page.locator('.mp-go').innerText(), /Continue.*2[/]4/);
      await page.locator('.mp-go').press('Enter');
      await page.locator('.mp-tip').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('.ct-retire').press('Enter');
      await page.locator('.mp-verdict').waitFor();
      assert.equal(await page.locator('.mp-verdict h1').innerText(), 'Series defeat');
      assert.equal(await page.locator('.mp-next').count(), 0);
      await shot('retire');
      assert.deepEqual(errors, []);
      await page.close();
      console.log('WebGL2 EN DQ + temporary resume + series retirement');
      continue;
    }
    await page.locator('.mp-rule').press(en ? 'b' : 'c');
    console.log('choice', await page.locator('.mp-rule').inputValue());
    if (en) {
      await page.locator('.mp-tabs button').nth(1).press('Enter');
      await page.locator('.mp-mode').selectOption('complex');
      await page.locator('.mp-opponent').selectOption('awd_rally');
      await page.locator('.mp-role').selectOption('0');
    }
    await page.locator('.mp-role').waitFor();
    assert.equal(await page.locator('.mp-mode option').count(), 4);
    await shot('menu');
    const stores = () =>
      page.evaluate(async () => [
        JSON.stringify(localStorage),
        JSON.stringify(sessionStorage),
        JSON.stringify(await indexedDB.databases()),
      ]);
    const before = await stores();
    await page.locator('.mp-go').press('Enter');
    await page.locator('.mp-tip').waitFor();
    const status = page.locator('.ct-duel-clock');
    assert.match(await status.innerText(), en ? /Leader/ : /후행/);
    await page.keyboard.down('w');
    await page.waitForFunction(() => !document.querySelector('.ct-banner')?.textContent);
    await shot('roll');
    await page.keyboard.up('w');
    await page.keyboard.press('Escape');
    await page.locator('.ct-retire').press('Enter');
    await page.locator('.ct-result').waitFor();
    await shot('result');
    await page.keyboard.press('r');
    await page.locator('.mp-tip').waitFor();
    await page.keyboard.press('r');
    await page.locator('.ct-result').waitFor();
    assert.match(await page.locator('.ct-verdict').innerText(), en ? /Recovery/ : /복구/);
    await page.keyboard.press('Escape');
    await page.locator('.mp-go').waitFor();
    assert.deepEqual(await stores(), before);
    assert.deepEqual(errors, []);
    console.log(en ? 'WebGL2 EN' : 'default KO', 'start, control, retire, rematch, DQ, storage OK');
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
