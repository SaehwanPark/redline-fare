import { graphicsError } from '../browser/graphics-errors';
import type { Browser, Page } from 'playwright';
import assert from 'node:assert/strict';
import { courses, type CourseId } from '../../src/shared/circuit/setup';
export async function inspect(
  browser: Browser,
  url: string,
  backend: string,
  track: CourseId,
  night: boolean,
  run: (page: Page) => Promise<void>,
  query = 'canopy',
) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
  });
  try {
    if (backend === 'webgl2')
      await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
    await page.goto(url + '?' + query);
    await page.click('.title-track');
    await page
      .locator('.ct-routes button')
      .nth(courses.findIndex((c) => c.id === track))
      .click();
    await page
      .locator('.ct-selects select')
      .first()
      .selectOption(process.env.REDLINE_LEGEND ?? 'ff_compact');
    await page
      .locator('.ct-selects select')
      .last()
      .selectOption(night ? 'late_night' : 'midday');
    await page.click('.ct-go');
    await page.waitForSelector('.ct-live');
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.fonts.ready);
    await run(page);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
