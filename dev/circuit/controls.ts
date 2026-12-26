import { preview } from 'vite';
import { chromium, type Page } from 'playwright';
import { VEHICLE_PRESETS, VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { candidateRun } from '../art/served';
import { SETTINGS_KEY } from '../../src/settings-store';
import { SAVE_KEY } from '../../src/progression-store';
import { installPad } from './gamepad';
import { checkControllerAudio } from './controller-sound';
import { revisit } from './revisit';

const output = process.env.REDLINE_CANDIDATE
  ? join(process.env.REDLINE_CANDIDATE, 'circuit-controls')
  : 'artifacts/browser/circuit-controls';
mkdirSync(output, { recursive: true });
async function checkGarage(page: Page) {
  const car = page.locator('.ct-selects:not(.ct-section) select').first();
  const image = page.locator('.ct-showroom');
  const size = await image.evaluate(async (el) => {
    const url = getComputedStyle(el).backgroundImage;
    const atlas = new Image();
    atlas.src = url.slice(5, -2);
    await atlas.decode();
    return [atlas.naturalWidth, atlas.naturalHeight];
  });
  assert.deepEqual(size, [720, 320 * VEHICLE_PRESET_ORDER.length]);
  const positions = new Set();
  for (const id of VEHICLE_PRESET_ORDER) {
    await car.selectOption(id);
    positions.add(await image.evaluate((el) => getComputedStyle(el).backgroundPositionY));
    const p = VEHICLE_PRESETS[id];
    const output = page.locator('.ct-part output');
    const base = await output.allTextContents();
    assert.equal(base[1], p.drivetrain.peakTorqueNm + ' N·m');
    for (const row of await page.locator('.ct-part').all())
      await row.locator('button').last().click();
    const tuned = await output.allTextContents();
    assert.equal(tuned.length, 4);
    assert(tuned.every((value, i) => value !== base[i]));
    assert.equal(tuned[1], Math.round(p.drivetrain.peakTorqueNm * 1.42) + ' N·m');
    assert(
      await page.evaluate(
        () =>
          document.querySelector('.ct-go')!.getBoundingClientRect().bottom <= innerHeight &&
          Array.from(document.querySelectorAll('.ct-part')).every(
            (el) => el.scrollWidth <= el.clientWidth,
          ),
      ),
    );
    for (const row of await page.locator('.ct-part').all())
      await row.locator('button').first().click();
    assert.deepEqual(await output.allTextContents(), base);
  }
  assert.equal(positions.size, VEHICLE_PRESET_ORDER.length);
}
async function check(url: string, fallback: boolean) {
  const browser = await chromium.launch({ channel: 'chrome' });
  const backend = fallback ? 'gl' : 'gpu';
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const proof = candidateRun(page, url);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name: string) =>
    page.screenshot({ path: output + '/' + backend + '-' + name + '.png' });
  try {
    const { tap, hold } = await installPad(page);
    await page.addInitScript(
      ({ fallback, key }) => {
        if (fallback) Object.defineProperty(navigator, 'gpu', { value: undefined });
        localStorage.setItem(
          key,
          JSON.stringify({ language: fallback ? 'en' : 'ko', scheme: 'mouse_steer' }),
        );
      },
      { fallback, key: SETTINGS_KEY },
    );
    const save = () => page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
    const setup = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem('redline-fare:circuit:v1')!));
    await page.goto(url);
    await page.waitForSelector('.title-track');
    const before = await save();
    await shot('title');
    await tap(2);
    await page.waitForSelector('.ct-menu');
    assert.match(await page.innerText('.ct-road-ghost'), /개인 최고|Best/);
    await tap(13);
    await tap(15);
    assert.equal(await page.textContent('.ct-track-name h1'), 'Nordschleife');
    await tap(13);
    const map = page.locator('.map-switch input');
    if (await map.count()) {
      assert(await map.evaluate((el) => el === document.activeElement));
      await tap(0);
      assert(!(await map.isChecked()));
      await tap(0);
      assert(await map.isChecked());
      await tap(13);
    }
    await tap(14);
    await page.waitForSelector('.ct-drills');
    await tap(13);
    await tap(15);
    await tap(13);
    await tap(15);
    assert.equal(await page.locator('.ct-section select').inputValue(), '1');
    assert.notEqual(await page.locator('.ct-selects select').nth(1).inputValue(), 'ff_compact');
    await shot('menu');
    await hold(9, 1);
    await page.waitForSelector('.ct-live');
    await hold(9, 0);
    assert.equal(await page.locator('.ct-stop').count(), 0);
    assert.match(await page.innerText('.ct-hint'), /RT/);
    const moving = () =>
      page.waitForFunction(
        () => Number(document.querySelector('.ct-speed strong')?.textContent) > 6,
        {},
        { timeout: 4000 },
      );
    await page.keyboard.press('m');
    await page.waitForSelector('.ct-sound[aria-pressed=true]');
    await tap(11);
    await page.waitForSelector('.ct-sound[aria-pressed=false]');
    await hold(7, 0.8);
    await moving();
    await tap(3);
    await page.waitForTimeout(300);
    assert.equal(await page.textContent('.ct-speed strong'), '0');
    await hold(7, 0);
    await hold(7, 1);
    await moving();
    await hold(7, 0);
    await tap(9);
    await page.waitForSelector('.ct-stop');
    await tap(1);
    assert.equal(await page.locator('.ct-stop').count(), 0);
    await tap(8);
    await page.waitForSelector('.ct-menu');
    await tap(1);
    await page.waitForSelector('.title-track');
    assert.equal(await save(), before);
    await page.keyboard.press('c');
    await page.waitForSelector('.ct-drills');
    await page.click('.ct-setup > .ct-choice:first-child button:first-child');
    await page.keyboard.press('n');
    await page.keyboard.press('g');
    await page.keyboard.press('g');
    await page.locator('.ct-menu button:focus').blur();
    await page.keyboard.press('Enter');
    await page.waitForSelector('.ct-live');
    assert.equal((await setup()).guide, false);
    assert.equal((await setup()).ghost, false);
    await tap(2);
    await tap(5);
    await tap(4);
    assert.equal((await setup()).hood, true);
    await page.waitForSelector('.ct-view[aria-pressed=true]');
    await shot('hood');
    await page.keyboard.press('v');
    assert.equal((await setup()).hood, false);
    await page.locator('.ct-view[data-view=cockpit]').waitFor();
    await shot('cockpit');
    await page.locator('.ct-view').click();
    await page.locator('.ct-view[data-view=chase]').waitFor();
    assert.equal((await setup()).guide, true);
    assert.equal((await setup()).ghost, true);
    await page.keyboard.down('w');
    await moving();
    await page.mouse.move(400, 240);
    await page.mouse.down();
    await page.mouse.move(453, 240, { steps: 5 });
    await page.waitForFunction(
      () => document.querySelector('.hud-steering')?.textContent?.includes('→'),
      {},
      { timeout: 3000 },
    );
    await shot('steer');
    await page.mouse.up();
    await page.keyboard.press('r');
    await page.keyboard.up('w');
    await page.waitForSelector('.ct-hint');
    assert.equal(await page.textContent('.ct-speed strong'), '0');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.ct-stop');
    await page.click('.ct-stop button:last-child');
    await page.waitForSelector('.ct-menu');
    await checkGarage(page);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.title-track');
    assert.equal(await save(), before);
    assert.deepEqual(errors, []);
    const audio = await checkControllerAudio(browser, url, fallback);
    if (proof) {
      const report = {
        candidate: await proof(),
        audio,
        chrome: browser.version(),
        backend: fallback ? 'webgl2' : 'webgpu',
        tuned: VEHICLE_PRESET_ORDER,
        errors,
      };
      writeFileSync(join(output, backend + '.json'), JSON.stringify(report, null, 2) + '\n');
    }
    if (process.argv.includes('--repeat'))
      await revisit(browser, url, fallback, output + '/' + backend + '-revisit.json');
    console.log(backend, 'virtual pad menu, audio, held trigger reset, keyboard and mouse OK');
  } catch (e) {
    console.error(errors);
    await shot('failure');
    throw e;
  } finally {
    await browser.close();
  }
}
const server = await preview({
  build: { outDir: process.env.REDLINE_BUILD_DIR ?? 'dist' },
  preview: { host: '127.0.0.1', port: 4196 },
});
try {
  const url = server.resolvedUrls!.local[0]!;
  await check(url, false);
  await check(url, true);
} finally {
  await server.close();
}
