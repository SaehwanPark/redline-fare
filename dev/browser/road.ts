import { issued, useLicense } from './licensed';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { RoadExam } from '../../src/core/road-exam';
import { collisionFrames, driveRoad } from '../headless/road-driver';
import { chromeBuild } from './production';
import { installClock, saveKey } from './keyboard';
import { installDrawCounter, measureDraws } from './draw-calls';
import { useEnglish } from './language';

const exam = await RoadExam.create();
exam.accept();
const { frames } = driveRoad(exam);
assert(exam.passed);
const firstScore = exam.score;
exam.restart();
const impact = collisionFrames(exam);
assert.equal(exam.fault, 'collision');
assert.equal(exam.count, 2);
exam.restart();
const retry = driveRoad(exam).frames;
assert(exam.passed);
exam.city.dispose();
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
  async function play(keys: string[]) {
    for (let i = 0; i < keys.length; i += 40) {
      peak = Math.max(peak, ...(await page.evaluate(measureDraws, keys.slice(i, i + 40))));
      if (keys === frames && (i === 680 || i === 0))
        await page.screenshot({ path: path + i + '.png' });
    }
    await page.evaluate(measureDraws, ['']);
    assert.equal(
      await page.evaluate((k) => localStorage.getItem(k), saveKey),
      JSON.stringify(issued),
    );
    return page.locator('.dc-panel h1').innerText();
  }
  const result = await play(frames);
  assert.match(result, fallback ? /Road test passed/ : /도로주행 합격/);
  assert(result.endsWith(' ' + firstScore));
  await page.keyboard.press('r');
  const failure = await play(impact);
  assert.equal(failure, fallback ? 'Heavy collision' : '강한 충돌');
  assert.match(
    await page.locator('.dc-panel').innerText(),
    fallback ? /Retry from checkpoint 2/ : /2번째 경유지/,
  );
  await page.screenshot({ path: path + '-collision.png' });
  await page.keyboard.press('r');
  const recovered = await play(retry);
  assert.match(recovered, fallback ? /Road test passed/ : /도로주행 합격/);
  assert(recovered.endsWith(' ' + exam.score));
  console.log({ fallback, peak, result, failure, recovered });
  assert(peak > 0 && peak <= 100);
  assert.deepEqual(errors, []);
  await page.close();
});
