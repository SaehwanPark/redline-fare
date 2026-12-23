// Exercise actual failed network requests, including the two JS chunks.
// The route refuses the requested path only. It never substitutes content.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright';
import { SAVE_KEY } from '../../src/progression-store';
import { SETTINGS_KEY } from '../../src/settings-store';
import { uncachedNavigations } from '../art/served';
import { installDrawCounter } from '../browser/draw-calls';
import { graphicsError } from '../browser/graphics-errors';
import { useLicense } from '../browser/licensed';
import { type Release, withRelease } from './release-site';

const cases = {
  menu: /^assets\/circuit-session-[\w-]+\.js$/,
  stylesheet: /^assets\/circuit-session-[\w-]+\.css$/,
  preview: /^circuits\/legends\.webp$/,
  body: /^assets\/track-body-[\w-]+\.js$/,
  course: /^circuits\/gp\.json$/,
  reference: /^circuits\/ghosts\/gp-gt2\.bin$/,
};
type Test = keyof typeof cases;

async function select(page: Page) {
  await page.click('.title-track');
  await page.click('.ct-roster button:last-child');
  await page.locator('.ct-routes button').first().click();
  await page.locator('.ct-selects select').first().selectOption('gt2');
  const target = await page.innerText('.ct-reference-heading b');
  assert(target.startsWith('Game AI · '));
  return target;
}

async function drive(page: Page, target: string) {
  await page.waitForSelector('.ct-live');
  await page.locator('.ct-ghost-source').filter({ hasText: target }).waitFor();
  assert.equal(await page.locator('canvas').count(), 1);
  await page.keyboard.down('w');
  await page.locator('.ct-speed strong').filter({ hasText: /[1-9]/ }).waitFor();
  await page.keyboard.up('w');
  await page.keyboard.press('p');
  await page.waitForSelector('.ct-stop');
  const counts = await page.evaluate(() => window.drawCount);
  assert(counts.webgpu + counts.webgl2 > 0);
  return counts.webgpu ? 'webgpu' : 'webgl2';
}

async function retry(
  release: Release,
  browser: Browser,
  url: string,
  test: Test,
  fallback: boolean,
) {
  const names = Object.keys(release.manifest.files).filter((n) => cases[test].test(n));
  assert.equal(names.length, 1);
  const name = names[0]!,
    path = new URL(name, url).href;
  const backend = fallback ? 'webgl2' : 'webgpu';
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
  page.setDefaultTimeout(12000);
  const proof = await uncachedNavigations(page, url);
  assert(proof);
  const errors: string[] = [],
    alerts: string[] = [],
    failures: string[] = [];
  let offline = true,
    refused = 0;
  const career = () => page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error' && !graphicsError.test(m.text())) return;
    if (m.location().url === path && m.text().includes('ERR_INTERNET_DISCONNECTED')) return;
    errors.push(m.text());
  });
  page.on('requestfailed', (r) => {
    const reason = r.failure()?.errorText;
    if (r.url() === path && reason === 'net::ERR_INTERNET_DISCONNECTED') failures.push(reason);
    else errors.push(r.url() + ' ' + reason);
  });
  page.on('dialog', async (d) => {
    alerts.push(d.message());
    await d.accept();
  });
  await page.route(path, async (route) => {
    if (!offline) return route.continue();
    refused++;
    await route.abort('internetdisconnected');
  });
  const dir = join(release.root, 'reconnect');
  mkdirSync(dir, { recursive: true });
  const prefix = join(dir, backend + '-' + test);
  try {
    await useLicense(page);
    await page.addInitScript(installDrawCounter, fallback);
    await page.addInitScript(
      (key) => localStorage.setItem(key, JSON.stringify({ language: 'en', muted: true })),
      SETTINGS_KEY,
    );
    await page.goto(url, { waitUntil: 'networkidle' });
    const before = await career();
    assert(before && refused === 0);
    const failed = page.waitForEvent('requestfailed', (r) => r.url() === path);
    const menu = test === 'menu' || test === 'stylesheet';
    let target = '';
    if (menu) await page.click('.title-track');
    else {
      target = await select(page);
      if (test !== 'preview') await page.click('.ct-go');
    }
    await failed;
    let retry = 'same menu';
    if (menu) {
      await page.waitForSelector('.title-track');
      await page.waitForSelector('canvas');
      assert.deepEqual(alerts, ['Could not load circuit menu.']);
    } else if (test === 'reference') {
      await page.waitForSelector('.ct-retry');
      assert((await page.innerText('.ct-clock')).includes('AI ghost unavailable'));
    } else if (test === 'preview') {
      // The missing illustration must not block vehicle choice or driving.
      await page.click('.ct-go');
      assert.equal(await drive(page, target), backend);
    } else {
      await page.waitForSelector('.ct-error');
      assert.equal(await page.locator('canvas').count(), 0);
      assert(await page.isEnabled('.ct-go'));
    }
    await page.screenshot({ path: prefix + '-blocked.png' });
    assert.equal(await career(), before);
    offline = false;
    if (test === 'reference') {
      retry = 'running session';
      await page.click('.ct-retry');
    } else if (!menu && test !== 'preview') {
      await page.click('.ct-go');
      await page.waitForSelector('.ct-error, .ct-live');
      if (test === 'body' && (await page.locator('.ct-error').count())) retry = 'reload';
    } else retry = 'reload';
    // A fresh document also clears cached module failures and failed
    // background images. Keep the origin and all saved records unchanged.
    if (retry === 'reload') {
      await page.waitForLoadState('networkidle');
      await page.reload({ waitUntil: 'networkidle' });
      target = await select(page);
      await page.click('.ct-go');
    }
    assert.equal(await drive(page, target), backend);
    assert.equal(await career(), before);
    await page.screenshot({ path: prefix + '-back.png' });
    const candidate = await proof();
    assert.equal(candidate.files[name], release.manifest.files[name]!.sha256);
    assert(refused > 0 && failures.length === refused);
    assert.deepEqual(errors, []);
    if (!menu) assert.deepEqual(alerts, []);
    const result = {
      candidate,
      tools: release.tools,
      chrome: browser.version(),
      test,
      backend,
      name,
      refused,
      failures,
      alerts,
      retry,
      target,
      errors,
    };
    writeFileSync(prefix + '.json', JSON.stringify(result, null, 2) + '\n');
    console.log(backend, test, refused, retry, target);
  } catch (e) {
    console.error(
      backend,
      test,
      errors,
      refused,
      alerts,
      (await page.innerText('body')).slice(-255),
    );
    await page.screenshot({ path: prefix + '-failure.png' });
    throw e;
  } finally {
    await page.close();
  }
}

await withRelease(async (release, browser, url) => {
  for (const fallback of [false, true])
    for (const test of Object.keys(cases) as Test[])
      await retry(release, browser, url, test, fallback);
});
