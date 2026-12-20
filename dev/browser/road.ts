import { issued, useLicense } from './licensed';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { RoadExam } from '../../src/core/road-exam';
import { driveRoad } from '../headless/road-driver';
import { chromeBuild } from './production';
import { installClock, saveKey } from './keyboard';
import { installDrawCounter, measureDraws } from './draw-calls';
import { useEnglish } from './language';

const exam = await RoadExam.create();
exam.accept();
const { frames } = driveRoad(exam);
exam.city.dispose();
assert(exam.passed);
mkdirSync('artifacts/browser/road', { recursive: true });
await chromeBuild(async (browser, url, fallback) => {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (fallback) await useEnglish(page);
  await page.addInitScript(installClock, 50);
  await page.addInitScript(installDrawCounter, fallback);
  await useLicense(page);
  await page.goto(url + '?center=road');
  await page.locator('[data-road=offered]').waitFor({ state: 'attached' });
  await page.evaluate(measureDraws, ['']);
  await page.keyboard.press('f');
  let peak = 0;
  const path = 'artifacts/browser/road/' + (fallback ? 'gl' : 'gpu');
  for (let i = 0; i < frames.length; i += 40) {
    peak = Math.max(peak, ...(await page.evaluate(measureDraws, frames.slice(i, i + 40))));
    if (i === 680 || i === 0) await page.screenshot({ path: path + i + '.png' });
  }
  const result = await page.locator('.dc').innerText();
  console.log({ fallback, peak, result });
  assert.match(result, fallback ? /Road test passed/ : /도로주행 합격/);
  assert(peak > 0 && peak <= 100);
  assert.equal(
    await page.evaluate((k) => localStorage.getItem(k), saveKey),
    JSON.stringify(issued),
  );
  assert.deepEqual(errors, []);
  await page.close();
});
