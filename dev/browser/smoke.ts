import { useLicense } from './licensed';
import { useEnglish } from './language';
import { checkEmbed } from './iframe';
import { startShift, quickControls } from './start-shift';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { chromium, firefox, webkit, type Browser } from 'playwright';
import { productionSite } from './production';
import { parseProgressionState } from '../../src/shared/progression';

const key = 'drive-lets-drive:progression:v1';
const before = readFileSync('artifacts/before-rr.json', 'utf8');
const restored = parseProgressionState(
  JSON.parse(readFileSync('artifacts/progression.json', 'utf8')),
);
assert(restored && restored.activeVehicleId === 'rr_classic');
const tripLabel = restored.completedCalls + ' trips';
const ratingLabel = '★ ' + (restored.totalStars / restored.ratedCalls).toFixed(1);
mkdirSync('artifacts/browser', { recursive: true });

async function check(browser: Browser, url: string, engine: string) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (engine === 'fallback')
    await context.addInitScript(() =>
      Object.defineProperty(navigator, 'gpu', { value: undefined }),
    );
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await useEnglish(page);
  await useLicense(page);
  await page.goto(url);
  await startShift(page);
  await button('Accept (F)').waitFor();
  for (const shortcut of ['Control+f', 'Meta+f', 'Alt+f']) {
    await page.keyboard.press(shortcut);
    assert(await button('Accept (F)').isVisible(), shortcut + ' accepted an offer');
  }
  await page.keyboard.press('g');
  const garage = page.getByRole('dialog', { name: 'Garage & Tuning' });
  await garage.waitFor();
  assert(await button('Close (G)').evaluate((el) => document.activeElement === el));
  await page.keyboard.press('Tab');
  assert(
    await garage.evaluate(
      (modal) => document.activeElement === document.body || modal.contains(document.activeElement),
    ),
    'Tab reached controls behind the garage',
  );
  await button('Close (G)').focus();
  await page.keyboard.press('Space');
  await garage.waitFor({ state: 'hidden' });
  await page.keyboard.press('g');
  await garage.waitFor();
  await page.keyboard.press('Escape');
  await garage.waitFor({ state: 'hidden' });
  assert.equal(await page.getByRole('dialog').count(), 0);
  await page.keyboard.press('t');
  assert.equal(await page.locator('.lil-gui').count(), 0);
  assert.equal(await button('Tune').count(), 0);
  await page.keyboard.press('f');
  await page.locator('.hud-ride-card').waitFor();
  for (const [width, height] of [
    [800, 600],
    [960, 540],
    [1280, 720],
  ] as const) {
    await page.setViewportSize({ width, height });
    const nav = await page.locator('.hud-nav-banner').boundingBox();
    const hud = await page.locator('.hud-top-right').boundingBox();
    const bottom = await page.locator('.hud-bottom-row').boundingBox();
    assert(
      nav && hud && bottom && nav.x + nav.width <= hud.x && bottom.y + bottom.height <= height,
      'HUD overlap at ' + width,
    );
  }
  await quickControls(page);
  await button('Perf').click();
  await quickControls(page);
  await page.waitForFunction(
    () => Number(document.querySelectorAll('.hud-perf strong')[3]?.textContent) > 0,
  );
  const stats = await page.locator('.hud-perf strong').allTextContents();
  assert(Number(stats[3]) <= 100);
  if (engine === 'fallback') assert(stats[6]?.includes('WebGL2'));
  await page.keyboard.down('w');
  await page.waitForFunction(() => Number(document.querySelector('.hud-speed')?.textContent) > 5);
  await page.keyboard.up('w');
  await page.keyboard.press('p');
  await button('Resume').waitFor();
  assert(await button('Resume').evaluate((el) => document.activeElement === el));
  const attribution = page.getByRole('link', { name: 'OpenStreetMap contributors' });
  assert(await attribution.isVisible());
  assert.equal(await attribution.getAttribute('href'), 'https://www.openstreetmap.org/copyright');
  assert.match(await page.getByRole('dialog').innerText(), /ODbL 1\.0/);
  await page.keyboard.press('Space');
  await button('Resume').waitFor({ state: 'hidden' });
  await page.keyboard.press('r');
  await button('Accept (F)').waitFor();
  await quickControls(page);
  await button('Perf').click();
  await quickControls(page);
  await page.screenshot({ path: 'artifacts/browser/' + engine + '.png' });
  await page.evaluate(([k, value]) => localStorage.setItem(k!, value!), [key, before]);
  await page.reload();
  await startShift(page);
  const older = await context.newPage();
  older.on('pageerror', (e) => errors.push(e.message));
  await older.goto(url);
  await startShift(older);
  await older.getByRole('button', { name: 'Accept (F)' }).waitFor();
  await page.bringToFront();
  await button('Garage').click();
  const vehicle = page.locator('.hud-vehicle-card').filter({ hasText: '911 Heritage' });
  await vehicle.click();
  await page.waitForFunction(
    (k) => JSON.parse(localStorage.getItem(k) ?? '{}').activeVehicleId === 'rr_classic',
    key,
  );
  const read = async () =>
    JSON.parse(await page.evaluate((k) => localStorage.getItem(k) ?? 'null', key)) as unknown;
  assert.deepEqual(await read(), restored);
  // A tab left on the pre-purchase balance must not undo the purchase.
  await older.bringToFront();
  await older.getByText('Not saving · Reload for latest save').waitFor();
  await quickControls(older);
  await older.getByRole('button', { name: 'FF', exact: true }).click();
  assert.deepEqual(await read(), restored);
  await older.reload();
  await startShift(older);
  await older.getByText(tripLabel, { exact: true }).waitFor();
  assert.equal(await older.locator('.hud-save-warning').count(), 0);
  await older.close();
  await page.bringToFront();
  await page.reload();
  await startShift(page);
  await page.getByText(tripLabel, { exact: true }).waitFor();
  await page.locator('.hud-wallet-bar').getByText(ratingLabel, { exact: true }).waitFor();
  await button('Garage').click();
  assert((await vehicle.innerText()).includes('Active'));
  assert(
    await vehicle.evaluate((car) => {
      const box = car.getBoundingClientRect(),
        list = car.parentElement!.getBoundingClientRect();
      return box.top >= list.top && box.bottom <= list.bottom;
    }),
    'Saved car opened outside the visible vehicle list',
  );
  await page.locator('.hud-upgrade-list').evaluate((list) => {
    list.scrollTop = list.scrollHeight;
  });
  assert(await button('Close (G)').isVisible());
  await page.locator('.hud-vehicle-card').filter({ hasText: 'Civic Hatch' }).click();
  await page.getByText('Street Turbo', { exact: true }).waitFor();
  await vehicle.click();
  await button('Close (G)').click();
  assert.deepEqual(await read(), restored);
  await quickControls(page);
  await button('Mini').click();
  await page
    .locator('.hud-pill.is-active')
    .filter({ hasText: /^Mini$/ })
    .waitFor();
  await button('Garage').click();
  await button('Fit Street Turbo').click();
  await page.getByText('Street Turbo', { exact: true }).waitFor();
  await button('Close (G)').click();
  await button('Philly').click();
  await page
    .locator('.hud-pill.is-active')
    .filter({ hasText: /^Philly$/ })
    .waitFor();
  await page.getByText(tripLabel, { exact: true }).waitFor();
  assert.deepEqual(await read(), restored);
  // A v0.4.0 save has no rating history. It must keep its assets without
  // inventing ratings when the player selects the same car again.
  const legacy = JSON.parse(JSON.stringify(restored));
  delete legacy.totalStars;
  delete legacy.ratedCalls;
  await page.evaluate(
    ([k, value]) => localStorage.setItem(k!, value!),
    [key, JSON.stringify(legacy)],
  );
  await page.reload();
  await startShift(page);
  await page.getByText(tripLabel, { exact: true }).waitFor();
  await page.locator('.hud-wallet-bar').getByText('★ —', { exact: true }).waitFor();
  await quickControls(page);
  await button('RR').click();
  assert.deepEqual(await read(), { ...legacy, totalStars: 0, ratedCalls: 0 });
  // Verify that an unreadable value survives the first fresh save.
  const damaged = '{"wallet":12,';
  await page.evaluate(([k, value]) => localStorage.setItem(k!, value!), [key, damaged]);
  await page.reload();
  await page.locator('[data-license=learner]').waitFor();
  await page.keyboard.press('g');
  await page.locator('.hud-vehicle-card').first().click();
  assert.equal(await page.evaluate((k) => localStorage.getItem(k + ':recovery'), key), damaged);
  const fresh = parseProgressionState(await read());
  assert(fresh && fresh.completedCalls === 0 && fresh.activeVehicleId === 'ff_compact');
  assert.deepEqual(errors, []);
  console.log(engine, browser.version(), stats.slice(0, 7));
  await context.close();
}
const server = await productionSite(4187);
try {
  const { url } = server;
  for (const engine of process.argv.length > 2 ? process.argv.slice(2) : ['chrome', 'fallback']) {
    const browser =
      engine === 'firefox'
        ? await firefox.launch()
        : engine === 'webkit'
          ? await webkit.launch()
          : await chromium.launch({ channel: 'chrome' });
    try {
      await check(browser, url, engine);
      if (engine === 'chrome' || engine === 'firefox') await checkEmbed(browser, url, true);
      if (engine !== 'fallback') await checkEmbed(browser, url, false);
    } catch (error) {
      console.error(engine, error);
      process.exitCode = 1;
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
