import { useLicense } from './licensed';
import { useEnglish } from './language';
import { startShift, quickControls } from './start-shift';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { preview } from 'vite';

const dir = process.env.REDLINE_VISIBILITY_DIR ?? 'artifacts/browser/day-stages';
mkdirSync(dir, { recursive: true });

// Sample the composited frame. Canvas readback from the WebGL drawing buffer
// can return an all-black image between frames even when rendering is correct.
async function measure(page: Page, path: string) {
  const png = await page.screenshot({ path });
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No 2D canvas for screenshot analysis');
    context.drawImage(image, 0, 0);
    // Default Philly spawn, stationary FF compact, 1280×720 at device scale 1.
    // Follow the top edge of both tail lamps. The 1.30.0 chase lens moves
    // the hatch down by 12 pixels, placing the old sample on the glass.
    if (image.width !== 1280 || image.height !== 720) throw Error('Unexpected spawn viewport');
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    let lampTop = 570;
    for (; lampTop < 650; lampTop++) {
      let pair = 0;
      for (const x of [565, 678]) {
        let red = 0;
        for (let i = x; i < x + 40; i++) {
          const j = (lampTop * image.width + i) * 4;
          const r = pixels[j]!;
          if (r > 22 && r > pixels[j + 1]! * 1.5 && r > pixels[j + 2]! * 1.3) red++;
        }
        if (red >= 20) pair++;
      }
      if (pair === 2) break;
    }
    if (lampTop === 650) throw Error('Tail lamp pair missing');
    const trunkY = lampTop - 21;
    const regions = {
      road: [285, 516, 90, 65],
      // The painted hatch panel is between the rear window and the tail lamps.
      trunk: [593, trunkY, 100, 10],
      sidewalk: [982, 443, 59, 24],
      wall: [180, 158, 200, 53],
    } as const;
    let paint = 0;
    const luma = { road: 0, trunk: 0, sidewalk: 0, wall: 0 };
    for (const key of Object.keys(regions) as (keyof typeof regions)[]) {
      const [x, y, w, h] = regions[key];
      const pixels = context.getImageData(x, y, w, h).data;
      const values = [];
      for (let i = 0; i < pixels.length; i += 4) {
        if (
          key === 'trunk' &&
          pixels[i + 2]! > pixels[i]! + 9 &&
          pixels[i + 2]! > pixels[i + 1]! + 6
        )
          paint++;
        values.push(0.2126 * pixels[i]! + 0.7152 * pixels[i + 1]! + 0.0722 * pixels[i + 2]!);
      }
      values.sort((a, b) => a - b);
      luma[key] = Number(values[values.length >> 1]!.toFixed(1));
    }
    if (paint < 950) throw Error('Hatch paint missing at ' + trunkY + ' (' + paint + '/1000)');
    return { ...luma, lampTop, trunkY, paint };
  }, png.toString('base64'));
}

const server = await preview({
  build: { outDir: process.env.REDLINE_BUILD_DIR ?? 'dist' },
  preview: { host: '127.0.0.1', port: 4196 },
});
try {
  const url = server.resolvedUrls?.local[0];
  assert(url);
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    const results = [];
    for (const fallback of [false, true]) {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
        deviceScaleFactor: 1,
      });
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      if (fallback)
        await page.addInitScript(() =>
          Object.defineProperty(navigator, 'gpu', { value: undefined }),
        );
      await useEnglish(page);
      await useLicense(page);
      await page.goto(url + '?seed=20261219');
      await startShift(page);
      await page.keyboard.press('f');
      await page.locator('.hud-nav-banner').waitFor();
      const prefix = dir + (fallback ? '/webgl2-' : '/default-');
      const perf = page.getByRole('button', { name: 'Perf', exact: true });
      for (const time of ['12:30', '18:00', '01:00', '07:30']) {
        if (time !== '12:30') await page.keyboard.press('l');
        await page.getByTitle('Advance time of day (L)').filter({ hasText: time }).waitFor();
        // Wait through the exponential lighting transition, including the last
        // fraction of the sunset light that can hide nighttime black clipping.
        await page.waitForTimeout(time === '12:30' ? 2000 : 5500);
        const luma = await measure(page, prefix + time.replace(':', '') + '.png');
        await quickControls(page);
        await perf.click();
        await page.locator('.hud-perf').waitFor();
        const stats = await page.locator('.hud-perf strong').allTextContents();
        const drawCalls = Number(stats[3]);
        const backend = stats[6];
        const row = { time, backend, drawCalls, triangles: stats[4], drs: stats[5], ...luma };
        results.push(row);
        writeFileSync(dir + '/stats.json', JSON.stringify(results, null, 2));
        assert(drawCalls > 0 && drawCalls <= 100, JSON.stringify(row));
        if (fallback) assert(backend?.includes('WebGL2'));
        // Loose bounds catch black clipping, allowing for GPU and DRS variance.
        if (time === '01:00' || time === '18:00') {
          assert(luma.road > 8 && luma.wall > 5 && luma.trunk > luma.road + 5, JSON.stringify(row));
        }
        await perf.click();
        await page.locator('.hud-perf').waitFor({ state: 'hidden' });
        await quickControls(page);
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.table(results);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
