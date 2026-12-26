import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { chromeBuild } from '../browser/production';
import { installDrawCounter } from '../browser/draw-calls';
import { installPad } from '../circuit/gamepad';
import { useLicense } from '../browser/licensed';
import { clickDrive } from '../browser/start-shift';
import { SETTINGS_KEY } from '../../src/settings-store';
import { VIEW_KEY } from '../../src/view-store';
import { parseLap } from '../../src/circuit-store';

const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/drive/60a';
mkdirSync(dir, { recursive: true });
// Keep the exact setup and valid personal lap from the original GP drive.
const baseline = JSON.parse(
  gunzipSync(readFileSync('docs/data/drive/60a/hood.json.gz')).toString(),
);
assert(parseLap(baseline.key, baseline.length, baseline.record));
const rows: object[] = [];
await chromeBuild(async (browser, url, gl) => {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  page.setDefaultTimeout(10000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(installDrawCounter, gl);
  await useLicense(page);
  const pad = await installPad(page);
  await page.addInitScript(
    ({ settings, gl, b }) => {
      if (localStorage.getItem(b.key)) return;
      localStorage.setItem(settings, JSON.stringify({ language: gl ? 'en' : 'ko', muted: true }));
      localStorage.setItem(b.key, JSON.stringify(b.record));
      localStorage.setItem(b.setupKey, JSON.stringify(b.setup));
    },
    { settings: SETTINGS_KEY, gl, b: baseline },
  );
  const press = (key: string) => page.keyboard.press(key);
  const wait = (s: string) => page.locator(s).waitFor();
  const resource = () =>
    page.evaluate(
      () =>
        performance.getEntriesByType('resource').filter((e) => /\/cockpit-[\w-]+\.js/.test(e.name))
          .length,
    );
  const saved = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), VIEW_KEY);
  const reading = async (mode: string, fov = 64) => {
    await wait('.view-notice[data-view="' + mode + '"]');
    const label = await page.locator('.view-notice').innerText();
    if (mode === 'cockpit') assert(label.includes(fov + '°') && label.includes('[ ]'));
    assert.deepEqual(await saved(), { mode, fov });
  };
  const speeds: number[] = [];
  const suffix = gl ? 'gl' : 'gpu';
  try {
    await page.goto(url + '?seed=71');
    await wait('.title-track');
    assert.equal(await resource(), 0);
    await press('c');
    await page.locator('.ct-go').click();
    await wait('.ct-view[data-view="hood"]');
    assert.equal(await resource(), 0);
    await page.keyboard.down('w');
    for (let i = 0; i < 30; i++) {
      const mode = ['cockpit', 'chase', 'hood'][i % 3]!;
      switch ((i + Math.floor(i / 3)) % 3) {
        case 0:
          await press('v');
          break;
        case 1:
          await page.locator('.ct-view').click();
          break;
        case 2:
          await pad.tap(4);
      }
      await wait('.ct-view[data-view="' + mode + '"]');
      await reading(mode);
      const camera = page.locator('.ct-view');
      const label = await camera.getAttribute('aria-label');
      assert(label && label === (await camera.getAttribute('title')));
      assert.match(label, gl ? /Change view/ : /시점 변경/);
      speeds.push(Number(await page.locator('.ct-speed .meter-digits').textContent()));
    }
    await page.keyboard.up('w');
    assert(speeds.at(-1)! > speeds[0]! + 8, JSON.stringify(speeds));
    assert.equal(await resource(), 1);
    await press('v');
    await reading('cockpit');
    for (const [key, fov] of [
      ['[', 62],
      [']', 64],
      [']', 66],
      ['Backslash', 64],
    ] as const) {
      await press(key);
      await reading('cockpit', fov);
    }
    await page.reload();
    await page.locator('.title-links button:first-child').click();
    await page.locator('.settings-tabs button').nth(1).click();
    const slider = page.locator('input[name="camera-fov"]');
    assert(await page.locator('input[value="cockpit"]').isChecked());
    for (const [key, fov] of [
      ['End', 78],
      ['Home', 54],
    ] as const) {
      await slider.press(key);
      assert.equal((await saved()).fov, fov);
    }
    await page.screenshot({ path: dir + '/settings-' + suffix + '.jpg', quality: 95 });
    await page.locator('.reset-settings').click();
    assert.deepEqual(await saved(), { mode: 'chase', fov: 64 });
    await page.locator('input[value="cockpit"] + b').click();
    await slider.press('ArrowRight');
    await page.locator('.settings-menu footer button:last-child').click();
    assert.deepEqual(await saved(), { mode: 'cockpit', fov: 65 });
    assert.equal(await resource(), 0);
    const glances: string[] = [];
    for (const mode of ['city', 'mountain', 'circuit']) {
      await page.reload();
      await wait('.title-pass');
      assert.equal(await resource(), 0);
      if (mode === 'city') await clickDrive(page);
      else {
        await press(mode === 'circuit' ? 'c' : 'h');
        await page.locator(mode === 'circuit' ? '.ct-go' : '.mp-go').click();
      }
      await wait('.drive-meter');
      await page.waitForFunction(() =>
        performance.getEntriesByType('resource').some((e) => /\/cockpit-[\w-]+\.js/.test(e.name)),
      );
      await press(']');
      await reading('cockpit', 67);
      await press('[');
      await reading('cockpit', 65);
      await page.screenshot({
        path: dir + '/controls-' + mode + '-' + suffix + '.jpg',
        quality: 95,
      });
      if (process.argv.includes('--rear')) {
        const rear = page.locator('.rear-notice');
        await page.keyboard.down('z');
        await rear.waitFor();
        await pad.hold(10, 1);
        await page.keyboard.up('z');
        await rear.waitFor();
        await pad.hold(10, 0);
        await rear.waitFor({ state: 'detached' });
        await pad.hold(10, 1);
        await rear.waitFor();
        await pad.hold(10, 0);
        await rear.waitFor({ state: 'detached' });
        await press('i');
        await page.locator('.meter-digits').waitFor({ state: 'hidden' });
        assert.equal(await page.locator('.drive-meter .meter-status').count(), 1);
        assert.deepEqual(await saved(), { mode: 'cockpit', fov: 65, hideMeter: true });
        await press('i');
        await wait('.meter-digits');
        glances.push(mode);
        assert.deepEqual(await saved(), { mode: 'cockpit', fov: 65 });
      }
      assert.equal(
        await page.evaluate((key) => localStorage.getItem(key), baseline.key),
        JSON.stringify(baseline.record),
      );
    }
    // A denied write must still switch views for this session.
    await page.evaluate((view) => {
      const setter = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === view) throw new DOMException('full', 'QuotaExceededError');
        return setter.call(this, k, v);
      };
    }, VIEW_KEY);
    await press('v');
    await wait('.ct-view[data-view="chase"]');
    assert.match(await page.locator('.view-notice').innerText(), /Session only|이번 주행만/);
    assert.deepEqual(await saved(), { mode: 'cockpit', fov: 65 });
    // A missing optional chunk should fall back without losing the choice or the lap.
    await page.route(/\/cockpit-[\w-]+\.js/, (route) => route.abort());
    await page.reload();
    await wait('.title-track');
    await press('c');
    await page.locator('.ct-go').click();
    await wait('.ct-view[data-view="chase"]');
    await wait('.view-notice[data-view="chase"]');
    assert.match(await page.locator('.view-notice').innerText(), /unavailable|로드 실패/);
    assert.deepEqual(await saved(), { mode: 'cockpit', fov: 65 });
    assert.equal(
      await page.evaluate((key) => localStorage.getItem(key), baseline.key),
      JSON.stringify(baseline.record),
    );
    assert.deepEqual(errors, []);
    rows.push({ suffix, speeds, lap: baseline.record.time, view: await saved(), glances });
    console.log(suffix, speeds[0], speeds.at(-1), '30 switches, 3 reopens, failed write OK');
  } finally {
    await page.close();
  }
});
writeFileSync(dir + '/controls.json.gz', gzipSync(JSON.stringify(rows)));
