import { graphicsError } from '../browser/graphics-errors';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import type { Browser } from 'playwright';
import { SAVE_KEY } from '../../src/progression-store';
import { SETTINGS_KEY } from '../../src/settings-store';
import { courses, times } from '../../src/shared/circuit/setup';
import { VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import { useLicense } from '../browser/licensed';

// Keep element handles out of the samples. Retaining a removed HUD through a
// Playwright handle retains the entire old session, including its track mesh.
export async function revisit(browser: Browser, url: string, fallback: boolean, output: string) {
  const page = await browser.newPage({
    viewport: { width: 800, height: 500 },
    reducedMotion: 'reduce',
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (
      m.type() === 'error' ||
      graphicsError.test(m.text()) ||
      /too many active|context lost/i.test(m.text())
    )
      errors.push(m.text());
  });
  try {
    if (fallback) {
      await useLicense(page);
      await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
    }
    const cdp = await page.context().newCDPSession(page);
    const save = () =>
      page.evaluate((keys) => keys.map((k) => localStorage.getItem(k)), [SAVE_KEY, SETTINGS_KEY]);
    const wait = (s: string) => page.locator(s).waitFor({ timeout: 12000 });
    await page.goto(url);
    await wait('.title-track');
    const before = await save();
    const rows = [];
    const pairs = courses.length * VEHICLE_PRESET_ORDER.length;
    for (let i = 0; i < pairs * 2; i++) {
      if (i % 6 === 0) {
        await page.keyboard.press('c');
        await wait('.ct-menu');
      }
      const track = i % courses.length;
      const car = VEHICLE_PRESET_ORDER[i % VEHICLE_PRESET_ORDER.length]!;
      const time = times[i % times.length]!;
      await page.locator('.ct-routes button').nth(track).click();
      await page.locator('.ct-selects select').first().selectOption(car);
      await page.locator('.ct-selects select').last().selectOption(time);
      await page.click('.ct-go');
      await wait('.ct-live');
      await page.keyboard.down('w');
      await page
        .locator('.ct-speed strong')
        .filter({ hasText: /[1-9]/ })
        .waitFor({ timeout: 5000 });
      await page.keyboard.up('w');
      await page.keyboard.press('v');
      await page.keyboard.press('p');
      await wait('.ct-stop');
      await page.click('.ct-stop section button:last-child');
      await wait('.ct-menu');
      await page.waitForTimeout(160);
      assert.equal(await page.locator('canvas').count(), 0);
      assert.deepEqual(await save(), before);
      await cdp.send('HeapProfiler.collectGarbage');
      const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage');
      const { nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters');
      rows.push({
        course: courses[track]!.id,
        car,
        time,
        usedSize,
        backingStorageSize,
        nodes,
        jsEventListeners,
      });
      if (i % 6 === 5) {
        await page.keyboard.press('Escape');
        await wait('.title-track');
        assert.deepEqual(await save(), before);
      }
    }
    writeFileSync(output, JSON.stringify({ chrome: browser.version(), fallback, rows, errors }));
    assert.deepEqual(errors, []);
    assert.equal(rows.at(-1)!.jsEventListeners, rows[pairs - 1]!.jsEventListeners);
    console.log('Course changes', rows.length, rows[pairs - 1], rows.at(-1));
  } finally {
    await page.close();
  }
}
