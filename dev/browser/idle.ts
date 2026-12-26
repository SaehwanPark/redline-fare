import { graphicsError } from './graphics-errors';
import { useLicense } from './licensed';
import { useEnglish } from './language';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from 'playwright';
import { installDrawCounter } from './draw-calls';
import { chromeBuild } from './production';

const baseline = process.argv.includes('--baseline');
const dir = process.env.REDLINE_IDLE_DIR ?? 'artifacts/browser/idle';
mkdirSync(dir, { recursive: true });

async function observe(page: Page, frames = 120) {
  return await page.evaluate(async (frames) => {
    for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame);
    const start = window.drawCount.webgl2 + window.drawCount.webgpu;
    let last = start,
      updates = 0,
      peak = 0;
    for (let i = 0; i < frames; i++) {
      await new Promise(requestAnimationFrame);
      const n = window.drawCount.webgl2 + window.drawCount.webgpu;
      if (n !== last) updates++;
      peak = Math.max(peak, n - last);
      last = n;
    }
    return { frames, updates, draws: last - start, peak };
  }, frames);
}

await chromeBuild(async (browser, url, fallback) => {
  const page = await browser.newPage({
    viewport: { width: 960, height: 540 },
    reducedMotion: 'reduce',
  });
  const backend = fallback ? 'webgl2' : 'webgpu';
  const prefix = dir + '/' + (baseline ? 'before-' : '') + backend;
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
  });
  await page.addInitScript(installDrawCounter, fallback);
  page.setDefaultTimeout(10_000);
  try {
    await useEnglish(page);
    await useLicense(page);
    await page.goto(url);
    await button('City driving').waitFor();
    const reduced = await observe(page);
    const still = await page.screenshot({ path: prefix + '-title.png' });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForFunction(
      () => document.querySelector<HTMLCanvasElement>('#canvas-root canvas')?.width === 1280,
    );
    const resized = await observe(page, 24);
    await page.setViewportSize({ width: 960, height: 540 });
    await observe(page, 12);
    assert(
      still.equals(await page.screenshot({ path: prefix + '-resized.png' })),
      'Static title differs after resizing twice',
    );
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const animated = await observe(page, 30);
    await button('Credits').click();
    const modal = await observe(page, 60);
    await page.keyboard.press('Escape');
    const closed = await observe(page, 30);
    await page.keyboard.press('f');
    await page.getByText(/Pick up ·/).waitFor();
    await page.keyboard.down('w');
    await observe(page, 70);
    await page.keyboard.up('w');
    await page.keyboard.press('p');
    await button('Resume').waitFor();
    // Compare identical focus and hover states on both sides of the panel change.
    await page.mouse.move(5, 5);
    const pause = await observe(page);
    const frozen = await page.screenshot({ path: prefix + '-pause.png' });
    await button('Settings').click();
    await button('Controls').click();
    await page.getByRole('slider', { name: 'Keyboard steering' }).press('End');
    const controls = await observe(page, 30);
    await page.keyboard.press('Escape');
    await button('Resume').waitFor();
    await page.mouse.move(5, 5);
    await observe(page, 12);
    const unchanged = frozen.equals(await page.screenshot({ path: prefix + '-back.png' }));
    await button('Resume').click();
    const resumed = await observe(page, 60);
    const count = await page.evaluate(() => window.drawCount);
    assert(count[backend] > 0);
    const report = {
      backend,
      version: browser.version(),
      reduced,
      resized,
      animated,
      modal,
      closed,
      pause,
      controls,
      unchanged,
      resumed,
      errors,
    };
    writeFileSync(prefix + '.json', JSON.stringify(report, null, 2) + '\n');
    console.log(report);
    assert.deepEqual(errors, []);
    for (const sample of [animated, closed, resumed]) {
      assert.equal(sample.updates, sample.frames);
      assert(sample.peak <= 100);
    }
    if (!baseline) {
      for (const sample of [reduced, resized, modal, pause, controls])
        assert.equal(sample.draws, 0);
      assert(unchanged, 'Pause view changed while editing keyboard sensitivity');
    }
  } finally {
    await page.close();
  }
});
