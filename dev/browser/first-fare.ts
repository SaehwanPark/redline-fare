import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright';
import { preview } from 'vite';
import { installDrawCounter } from './draw-calls';
import { saveKey } from './keyboard';

const dir = process.env.PHILLY_FIRST_DIR ?? 'artifacts/browser/first-fare';
mkdirSync(dir, { recursive: true });

async function checkLayout(page: Page, selectors: string[]) {
  const rectangles = [];
  const viewport = page.viewportSize()!;
  for (const selector of selectors) {
    const box = await page.locator(selector).boundingBox();
    assert(
      box &&
        box.width > 0 &&
        box.height > 0 &&
        box.x >= 0 &&
        box.y >= 0 &&
        box.x + box.width <= viewport.width &&
        box.y + box.height <= viewport.height,
      selector + ' outside viewport',
    );
    for (const other of rectangles)
      assert(
        box.y + box.height <= other.y ||
          other.y + other.height <= box.y ||
          box.x + box.width <= other.x ||
          other.x + other.width <= box.x,
        selector + ' overlaps ' + other.selector,
      );
    rectangles.push({ ...box, selector });
  }
}

async function firstCall(browser: Browser, url: string, fallback: boolean) {
  const prefix = dir + '/' + (fallback ? 'webgl2' : 'webgpu');
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors: string[] = [];
  let tracks = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('.ogg')) tracks++;
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || /validation error|shader error/i.test(message.text()))
      errors.push(message.text());
  });
  await page.addInitScript(installDrawCounter, fallback);
  try {
    await page.goto(url);
    const start = page.getByRole('button', { name: 'Start shift' });
    await start.waitFor();
    await page.evaluate(() => document.fonts.ready);
    const since = Date.now();
    const backend = await page.evaluate(() => (window.drawCount.webgpu > 0 ? 'WebGPU' : 'WebGL2'));
    assert.equal(backend, fallback ? 'WebGL2' : 'WebGPU');
    for (const [width, height] of [
      [800, 600],
      [960, 540],
      [1024, 768],
      [1260, 540],
      [1280, 720],
    ] as const) {
      await page.setViewportSize({ width, height });
      await checkLayout(page, ['.title-content h1', '.title-menu', '.title-bottom']);
      const wrapped = await start.evaluate((button) => {
        const title = document.createRange();
        for (const child of Array.from(button.childNodes))
          if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) {
            title.selectNodeContents(child);
            return title.getClientRects().length > 1;
          }
        throw Error('Missing button name');
      });
      assert(!wrapped, 'Start shift wrapped at ' + width);
    }
    await page.keyboard.press('g');
    await page.getByRole('dialog').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    for (const key of ['Control+f', 'Meta+f', 'Alt+f', 'w', 'p', 'r'])
      await page.keyboard.press(key);
    await start.waitFor();
    await page.screenshot({ path: prefix + '-menu.png' });
    // Count native draws in steady-state title frames independently of the HUD.
    const peak = await page.evaluate(async () => {
      let previous = window.drawCount.webgpu + window.drawCount.webgl2,
        maximum = 0;
      for (let i = 0; i < 120; i++) {
        await new Promise(requestAnimationFrame);
        const next = window.drawCount.webgpu + window.drawCount.webgl2;
        if (i) maximum = Math.max(maximum, next - previous);
        previous = next;
      }
      return maximum;
    });
    assert(peak > 0 && peak <= 100, 'Title draw calls ' + peak);
    // Exceed the original offer timeout in real time, including user gestures.
    await page.waitForTimeout(Math.max(0, 26000 - (Date.now() - since)));
    const waitedMs = Date.now() - since;
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), saveKey), null);
    assert.equal(tracks, 0, 'Title started music');
    assert.equal(await page.locator('.hud-call-card').count(), 0);
    if (fallback) await page.keyboard.press('Enter');
    else await start.click();
    const card = page.getByRole('region', { name: 'Ride request' });
    await card.waitFor();
    assert.match(await card.innerText(), /City Hall North Plaza/);
    assert.match(await card.innerText(), /I-676 Old City Exit/);
    assert(
      Number.parseInt(await card.locator('.hud-time').innerText()) >= 24,
      'Lost offer time on title',
    );
    const offer = await card.locator('.hud-call-header strong').innerText();
    await page.screenshot({ path: prefix + '-offer.png' });
    await page.getByRole('button', { name: 'Accept (F)' }).click();
    const hint = page.locator('.hud-ride-hint');
    await hint.waitFor();
    assert.match(await hint.innerText(), /Drive.*Steer.*Brake/s);
    for (const [width, height] of [
      [800, 600],
      [960, 540],
      [1260, 540],
      [1280, 720],
    ] as const) {
      await page.setViewportSize({ width, height });
      await checkLayout(page, [
        '.hud-nav-banner',
        '.hud-tools',
        '.hud-ride-card',
        '.hud-ride-hint',
        '.hud-map',
        '.hud-tacho',
      ]);
    }
    await page.screenshot({ path: prefix + '-directions.png' });
    await page.keyboard.down('w');
    await page.waitForFunction(
      () => Number(document.querySelector('.hud-speed')?.textContent) > 20,
    );
    await page.keyboard.up('w');
    assert(!(await hint.isVisible()));
    assert(tracks > 0, 'Audio missing during drive');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await start.waitFor();
    await page.waitForTimeout(900);
    const still = await page.screenshot();
    await page.waitForTimeout(750);
    assert(still.equals(await page.screenshot()), 'Reduced motion did not hold the title still');
    await page.keyboard.press('f');
    await page.locator('.hud-ride-card').waitFor();
    assert.deepEqual(errors, []);
    const result = { backend, browser: browser.version(), waitedMs, peak, offer, errors };
    console.log(result);
    writeFileSync(prefix + '.json', JSON.stringify(result, null, 2));
  } finally {
    await page.close();
  }
}

const server = process.env.PHILLY_URL
  ? null
  : await preview({
      build: { outDir: process.env.PHILLY_BUILD_DIR ?? 'dist' },
      preview: { host: '127.0.0.1', port: 0 },
    });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const url = process.env.PHILLY_URL ?? server?.resolvedUrls?.local[0];
  assert(url);
  for (const fallback of [false, true]) await firstCall(browser, url, fallback);
} finally {
  await browser.close();
  await server?.close();
}
