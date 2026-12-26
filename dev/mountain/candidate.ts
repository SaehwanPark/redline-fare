import { openCity } from '../browser/start-shift';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright';
import { uncachedNavigations } from '../art/served';
import { installDrawCounter } from '../browser/draw-calls';
import { installPad } from '../circuit/gamepad';
import { useLicense } from '../browser/licensed';
import { observeContest } from '../duel/watch';
import { SETTINGS_KEY } from '../../src/settings-store';
import { SAVE_KEY } from '../../src/progression-store';
import { asset, build, folder, verifiedSite, viewport } from './site';
import { drive } from './measure';
import { checkRound } from './budget';
import { restore } from './restore';

const { manifest, serve } = verifiedSite();
const seconds = process.argv.includes('--expand') ? 180 : 60;
const server = await serve();
const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });

async function city(page: Page) {
  await page.reload();
  await openCity(page);
  await page.locator('.title-drive').press('Enter');
  await page.locator('.hud-speed').waitFor();
  await page.keyboard.down('w');
  await page.waitForFunction(
    () => parseFloat(document.querySelector('.hud-speed')?.textContent ?? '0') >= 5,
  );
  await page.keyboard.up('w');
  await page.screenshot({ path: join(folder, 'city.png') });
  return page.locator('.hud-speed').innerText();
}
async function run(gl: boolean) {
  const name = (gl ? 'up' : 'down') + (seconds > 60 ? '-expanded' : '');
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  const errors: string[] = [];
  const save = (entry: string, data: unknown) =>
    writeFileSync(join(folder, name + entry + '.json'), JSON.stringify(data));
  try {
    const proof = await uncachedNavigations(page, server.url);
    assert(proof);
    const detach = await observeContest(page, server.url, build, true);
    await installPad(page);
    await page.addInitScript(installDrawCounter, gl);
    await useLicense(page);
    await page.addInitScript((key) => {
      localStorage.setItem(
        key,
        JSON.stringify({ language: 'ko', muted: false, graphics: 'adaptive', mix: { radio: 0 } }),
      );
    }, SETTINGS_KEY);
    page.on('console', (e) => {
      if (e.text().startsWith('Haruna ')) console.log(name, e.text());
      if (e.type() === 'error' || e.text().includes('validation error'))
        errors.push(e.text().slice(0, 225));
    });
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (u.protocol.startsWith('http') && u.origin !== new URL(server.url).origin)
        errors.push(u.href);
      if (u.pathname.endsWith('.ogg') && !u.pathname.includes('/audio/circuit-'))
        errors.push(u.pathname);
    });
    await page.goto(server.url);
    await page.locator('.title-pass').waitFor();
    const initial = await page.evaluate(() =>
      [
        ...performance.getEntriesByType('navigation'),
        ...performance.getEntriesByType('resource'),
      ].map((entry) => new URL(entry.name).pathname.slice(1) || 'index.html'),
    );
    const bytes = initial.reduce((n, path) => n + manifest.files[path]!.bytes, 0);
    assert(!initial.includes('circuits/haruna.json') && bytes <= 20_000_000);
    const career = await page.evaluate((k) => localStorage.getItem(k), SAVE_KEY);
    const records = gl ? null : await restore(page);
    if (records) console.log(name, 'restored', records.mountain.time, 'GP', records.display);
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), SAVE_KEY), career);
    await page.keyboard.press('h');
    await page.locator('.mp-rule').selectOption(gl ? 'breakaway' : 'classic');
    if (gl) await page.getByText('업힐', { exact: true }).press('Enter');
    await page.locator('.mp-car').selectOption(gl ? 'ae86' : 'gc8');
    await page.locator('.mp-opponent').selectOption(gl ? 'r32' : 'evo6');
    await page
      .locator('select')
      .last()
      .selectOption(gl ? 'midday' : 'late_night');
    assert.equal(await page.locator('.mp-role').inputValue(), '1');
    assert.equal(await page.locator('.mp-mode').inputValue(), 'full');
    await page.locator('.mp-go').press('Enter');
    await page.locator('.mp-tip').waitFor();
    await page.keyboard.press('n');
    await page.keyboard.press('n');
    await page.waitForFunction(
      () =>
        window.duelEngine.getActiveVoiceCount() === 15 &&
        window.zipSession!.renderer.stats.drawCalls > 0 &&
        !!window.duelBattle,
    );
    await detach();
    await page.screenshot({ path: join(folder, name + '-start.png') });
    assert.deepEqual(errors, []);
    console.log(name, 'start', browser.version(), bytes, 'bytes', manifest.zip);
    const result = await page.evaluate(drive, seconds);
    save('-drive', result);
    const verdict = page.locator(result.decision === 'swap' ? '.ct-banner' : '.ct-verdict');
    if (result.decision === 'swap')
      await verdict.filter({ hasText: '역할 교대' }).waitFor({ timeout: 1000 });
    else await verdict.waitFor({ timeout: 1000 });
    const label = await verdict.innerText();
    const margin = await page.locator('.ct-duel-clock span').innerText();
    await page.screenshot({ path: join(folder, name + '-result.png') });
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), SAVE_KEY), career);
    const citySpeed = gl ? null : await city(page);
    const receipt = await proof();
    assert.equal(receipt.zip, manifest.zip);
    for (const file of [
      asset('mountain-session'),
      'circuits/haruna.json',
      ...['shift', 'tyre', 'kerb', 'wake'].map((s) => 'audio/circuit-' + s + '.ogg'),
    ])
      assert(receipt.files[file], file);
    assert.deepEqual(errors, []);
    const data = {
      browser: browser.version(),
      initial,
      bytes,
      receipt,
      records,
      citySpeed,
      errors,
      label,
      margin,
      result,
    };
    save('', data);
    const timing = checkRound(result, gl);
    console.log('time sample', timing);
    console.log(
      name,
      label,
      margin,
      result.ticks,
      result.cars.map((c) => c.finish),
      result.peak,
      citySpeed,
    );
    return data;
  } catch (error) {
    console.error(
      name,
      errors,
      await page
        .locator('body')
        .innerText()
        .then((s) => s.slice(0, 255))
        .catch(() => null),
    );
    await page
      .screenshot({ path: join(folder, name + '-error.png'), timeout: 5000 })
      .catch(() => {});
    throw error;
  } finally {
    await page.close();
  }
}
export type RunReport = Awaited<ReturnType<typeof run>>;
try {
  if (!process.argv.includes('--gl')) await run(false);
  if (!process.argv.includes('--gpu')) await run(true);
} finally {
  await browser.close();
  await server.close();
}
