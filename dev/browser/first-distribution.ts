import { useLicense } from './licensed';
import assert from 'node:assert/strict';
import { chromeBuild } from './production';
import { startShift } from './start-shift';

await chromeBuild(async (browser, url, fallback) => {
  const page = await browser.newPage({
    viewport: { width: 960, height: 540 },
    reducedMotion: 'reduce',
  });
  try {
    if (fallback)
      await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
    await useLicense(page);
    async function draw(seed = '') {
      await page.goto(url + seed);
      await startShift(page);
      const card = page.locator('.hud-call-card');
      assert(parseInt(await card.locator('.hud-time').innerText()) >= 24);
      const pair = await card.locator('.hud-call-route').innerText();
      await page.keyboard.press('f');
      await page.locator('.hud-ride-hint').waitFor();
      return pair;
    }
    const fixed = await draw('?seed=20261219');
    assert.equal(await draw('?seed=20261219'), fixed);
    const routes = new Set<string>();
    for (let i = 0; i < 8; i++) routes.add(await draw());
    console.log(
      fallback ? 'WebGL2' : 'WebGPU',
      routes.size,
      'distinct initial routes in 8 sessions',
      fixed,
    );
    assert(routes.size >= 4);
  } finally {
    await page.close();
  }
});
