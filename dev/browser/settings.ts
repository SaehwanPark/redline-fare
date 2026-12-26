import { graphicsError } from './graphics-errors';
import { issued, useLicense } from './licensed';
import { useEnglish } from './language';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from 'playwright';
import { SETTINGS_KEY } from '../../src/settings-store';

import { SAVE_KEY } from '../../src/progression-store';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';
import { installDrawCounter } from './draw-calls';
import { chromeBuild } from './production';
import { checkSteering, checkMouseGauge } from './steering';

const dir = process.env.REDLINE_SETTINGS_DIR ?? 'artifacts/browser/settings';
mkdirSync(dir, { recursive: true });

declare global {
  interface Window {
    radioElement?: HTMLMediaElement;
  }
}

// Observe browser APIs, without adding any bridge or debug branch to dist.
function observeTrack() {
  const source = AudioContext.prototype.createMediaElementSource;
  AudioContext.prototype.createMediaElementSource = function (media) {
    window.radioElement = media;
    return source.call(this, media);
  };
}

// The initial WebGPU title settles once after the first queue submission.
// Measure changes separately from the initial PMREM and title draws.
async function waitForTitle(page: Page) {
  await page.locator('.title-city,.title-drive').waitFor();
  await page.evaluate(async () => {
    for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame);
  });
}
async function sample(page: Page, preset?: string) {
  const before = await page.evaluate(() => window.drawCount.webgpu + window.drawCount.webgl2);
  if (preset) await page.getByRole('radio', { name: preset, exact: true }).check();
  return await page.evaluate(async (start) => {
    const canvas = document.querySelector<HTMLCanvasElement>('#canvas-root canvas')!;
    const hud = document.querySelector<HTMLElement>('#hud-root')!;
    // An open settings menu now redraws only once for a graphics change.
    for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
    return {
      width: canvas.width,
      height: canvas.height,
      hudWidth: hud.clientWidth,
      hudHeight: hud.clientHeight,
      drawCalls: window.drawCount.webgpu + window.drawCount.webgl2 - start,
    };
  }, before);
}

await chromeBuild(async (browser, url, fallback) => {
  const page = await browser.newPage({
    viewport: { width: 960, height: 540 },
    reducedMotion: 'reduce',
  });
  const prefix = dir + '/' + (fallback ? 'webgl2' : 'webgpu');
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' || graphicsError.test(msg.text())) errors.push(msg.text());
  });
  page.setDefaultTimeout(10000);
  await page.addInitScript(installDrawCounter, fallback);
  await page.addInitScript(observeTrack);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const slider = (name: string) => page.getByRole('slider', { name, exact: true });
  const radio = (name: string) => page.getByRole('radio', { name, exact: true });
  const read = async () =>
    page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key) ?? 'null') as unknown,
      SETTINGS_KEY,
    );
  const fits = async () => {
    const card = page.locator('dialog[open] > .menu-card');
    assert(
      await card.evaluate(
        (node) => node.scrollHeight <= node.clientHeight && node.scrollWidth <= node.clientWidth,
      ),
      'Clipped menu',
    );
  };
  try {
    await useEnglish(page);
    await useLicense(page);
    await page.goto(url);
    await waitForTitle(page);
    await button('Settings').click();
    await fits();
    await page.screenshot({ path: prefix + '-display.png' });
    const quality = await sample(page, 'Quality');
    const performance = await sample(page, 'Performance');
    const restored = await sample(page, 'Quality');
    console.log(prefix, { quality, performance, restored });
    assert.deepEqual(quality, restored);
    assert.equal(quality.width, 960);
    assert.equal(quality.height, 540);
    assert.equal(performance.width, 768);
    assert.equal(performance.height, 432);
    assert(
      quality.drawCalls <= 100 &&
        performance.drawCalls > 0 &&
        performance.drawCalls < quality.drawCalls,
    );
    assert.equal(performance.hudWidth, quality.hudWidth);
    assert.equal(performance.hudHeight, quality.hudHeight);
    await radio('Performance').check();
    await page.keyboard.press('n');
    assert(
      !(await page.getByRole('checkbox', { name: 'Show route arrows on the road' }).isChecked()),
    );
    const waitChoice = page.locator('input[name=waitForFinish]');
    assert(!(await waitChoice.isChecked()));
    await waitChoice.check();

    await button('Controls').click();
    await fits();
    await slider('Keyboard steering').press('End');
    await slider('Mouse sensitivity').press('Home');
    await slider('Free look speed').press('ArrowLeft');
    await radio('Free look').check();
    await page.screenshot({ path: prefix + '-controls.png' });
    await button('Assists').click();
    await fits();
    await slider('Steering response').press('End');
    await slider('Countersteering').press('Home');
    await slider('Stability assist').press('ArrowLeft');
    await page.screenshot({ path: prefix + '-assists.png' });
    await button('Audio').click();
    await fits();
    await slider('Master').press('ArrowRight');
    await slider('Engine & tires').press('Home');
    await slider('Traffic').press('End');
    await slider('Directions & alerts').press('ArrowLeft');
    await slider('Radio').press('Home');
    await page.keyboard.press('m');
    assert(await page.getByRole('checkbox').isChecked());
    await page.screenshot({ path: prefix + '-audio.png' });
    await button('Done').click();
    const saved = {
      language: 'en',
      assists: { response: 150, countersteer: 0, stability: 99 },
      graphics: 'performance',
      guide: false,
      waitForFinish: true,
      scheme: 'mouse_freelook',
      keyboard: 150,
      mouse: 50,
      freelook: 95,
      muted: true,
      mix: { master: 0.66, drive: 0, traffic: 1, guidance: 0.87, radio: 0 },
    };
    assert.deepEqual(await read(), saved);
    await page.reload();
    await waitForTitle(page);
    assert.deepEqual(await sample(page), { ...performance, drawCalls: 0 });
    await button('Settings').click();
    assert(await radio('Performance').isChecked());
    assert(await waitChoice.isChecked());
    await button('Assists').click();
    assert.equal(await slider('Countersteering').inputValue(), '0');
    assert.equal(await slider('Stability assist').inputValue(), '99');
    assert.equal(await slider('Steering response').inputValue(), '150');
    await button('Controls').click();
    assert(await radio('Free look').isChecked());
    assert.equal(await slider('Keyboard steering').inputValue(), '150');
    await button('Audio').click();
    assert(await page.getByRole('checkbox').isChecked());
    assert.equal(await slider('Radio').inputValue(), '0');
    await page.keyboard.press('Escape');
    await button('City driving').click();
    await button('Start shift').click();
    await button('Accept (F)').click();
    await button('Unmute').click();
    assert(
      await page.evaluate(() => window.radioElement?.src === ''),
      'Music loaded despite zero volume',
    );
    await page.keyboard.down('w');
    await page.waitForFunction(
      () => Number(document.querySelector('.hud-speed')?.textContent) > 10,
    );
    await page.keyboard.press('p');
    await page.keyboard.up('w');
    await button('Resume').waitFor();
    const speed = await page.locator('.hud-speed').textContent();
    assert(Number(speed) > 0);
    await fits();
    await page.screenshot({ path: prefix + '-pause.png' });
    await page.getByRole('dialog').getByRole('button', { name: 'Garage', exact: true }).click();
    await page.keyboard.press('Escape');
    await button('Resume').waitFor();
    await button('Settings').click();
    await button('Reset display').click();
    await button('Controls').click();
    await button('Reset controls').click();
    await button('Assists').click();
    assert.equal(await slider('Steering response').inputValue(), '150');
    await button('Reset assists').click();
    await button('Audio').click();
    await button('Reset audio').click();
    assert.deepEqual(await read(), { ...DEFAULT_SETTINGS, language: 'en' });
    await button('Done').click();
    await button('Resume').waitFor();
    assert.equal(await page.locator('.hud-speed').textContent(), speed);
    await button('Resume').click();
    await page.waitForFunction(() => window.radioElement?.paused === false);
    await page.keyboard.press('p');
    await page.waitForFunction(() => window.radioElement?.paused === true);
    await button('Respawn').click();
    await button('Accept (F)').waitFor();
    assert(Number(await page.locator('.hud-speed').textContent()) < 2);
    assert.equal(
      await page.evaluate((k) => localStorage.getItem(k), SAVE_KEY),
      JSON.stringify(issued),
    );
    await page.waitForFunction(() => window.radioElement?.paused === false);

    // Change to a second owned car through the actual garage. Personal
    // preferences and the car's bought parts use separate storage keys.
    const initial = issued;
    const fleet = {
      ...initial,
      ownedVehicleIds: ['ff_compact', 'fr_coupe'],
      upgradesByVehicle: {
        ...initial.upgradesByVehicle,
        fr_coupe: { ...initial.upgradesByVehicle.fr_coupe, tires: 1 },
      },
    };
    await page.evaluate(({ key, fleet }) => localStorage.setItem(key, JSON.stringify(fleet)), {
      key: SAVE_KEY,
      fleet,
    });
    await page.reload();
    await waitForTitle(page);
    await button('Settings').click();
    await button('Assists').click();
    await slider('Countersteering').press('Home');
    await button('Done').click();
    await button('City driving').click();
    await button('Start shift').click();
    await button('Garage').click();
    await page.locator('.hud-vehicle-card').nth(2).click();
    await page.keyboard.press('Escape');
    await button('Pause').click();
    await button('Settings').click();
    await button('Assists').click();
    assert.equal(await slider('Countersteering').inputValue(), '0');
    await button('Reset assists').click();
    const progress = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!) as unknown,
      SAVE_KEY,
    );
    assert.deepEqual(progress, { ...fleet, activeVehicleId: 'fr_coupe' });

    await page.addInitScript((key) => {
      const put = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === key) throw new DOMException('Disabled', 'QuotaExceededError');
        put.call(this, k, v);
      };
    }, SETTINGS_KEY);
    await page.reload();
    await button('Settings').click();
    await radio('Quality').check();
    await page.getByText(/Session only/).waitFor();
    assert.deepEqual(await read(), { ...DEFAULT_SETTINGS, language: 'en' });
    await button('Done').click();
    await button('Settings').click();
    assert(await radio('Quality').isChecked());
    assert.deepEqual(errors, []);
    await page.close();
    await checkMouseGauge(browser, url, fallback, prefix);
    const steering = await checkSteering(browser, url, fallback);
    const result = {
      browser: browser.version(),
      steering,
      quality,
      performance,
      restored,
      pausedSpeed: Number(speed),
      errors,
    };
    writeFileSync(prefix + '.json', JSON.stringify(result, null, 2));
    console.log(prefix, 'PASS');
  } finally {
    if (!page.isClosed()) await page.close();
  }
});
