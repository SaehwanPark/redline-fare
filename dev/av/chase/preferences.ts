import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromeBuild } from '../../browser/production';
import { installDrawCounter } from '../../browser/draw-calls';
import { useLicense } from '../../browser/licensed';
import { clickDrive } from '../../browser/start-shift';
import { SETTINGS_KEY } from '../../../src/settings-store';
import { VIEW_KEY } from '../../../src/view-store';
import { hash } from '../../mountain/site';

const to = join(process.env.DRIVE_VIEWS_DIR ?? 'artifacts/av/65a', 'settings');
mkdirSync(to, { recursive: true });
await chromeBuild(async (browser, url, gl) => {
  const name = gl ? 'en' : 'ko';
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  page.setDefaultTimeout(45000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(installDrawCounter, gl);
  await useLicense(page);
  await page.addInitScript(
    ({ prefs, settings, name }) => {
      if (localStorage.getItem(prefs)) return;
      localStorage.setItem(settings, JSON.stringify({ language: name, muted: true }));
      localStorage.setItem(prefs, JSON.stringify({ mode: 'cockpit', fov: 72, hideMeter: true }));
    },
    { prefs: VIEW_KEY, settings: SETTINGS_KEY, name },
  );
  const open = async () => {
    await page.goto(url + '?seed=71');
    await page.locator('.title-links button:first-child').click();
    await page.locator('.settings-tabs button').nth(1).click();
    await page.locator('input[name="chase-distance"] + b').first().waitFor();
  };
  const saved = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), VIEW_KEY);
  const choice = (v: string) => page.locator('input[name="chase-distance"][value="' + v + '"]');
  const click = (v: string) =>
    page.locator('input[name="chase-distance"][value="' + v + '"] + b').click();
  const shots: Record<string, string> = {};
  async function capture(label: string) {
    const file = name + '-' + label + '.jpg';
    const bytes = await page.screenshot({ path: join(to, file), quality: 94 });
    shots[file] = hash(bytes);
  }
  try {
    await open();
    assert(await choice('near').isChecked());
    assert(await page.locator('input[value="cockpit"]').isChecked());
    assert.equal(await page.locator('[name="camera-fov"]').inputValue(), '72');
    const labels = await page.locator('input[name="chase-distance"] + b').allTextContents();
    assert.deepEqual(labels, gl ? ['Near', 'Far'] : ['근접', '원거리']);
    await click('far');
    const far = await saved();
    assert.deepEqual(far, { mode: 'cockpit', fov: 72, hideMeter: true, farChase: true });
    await open();
    assert(await choice('far').isChecked());
    await capture('restored');

    const fit = await page.locator('.settings-menu').evaluate((el) => {
      const footer = el.querySelector('footer')!.getBoundingClientRect();
      return [
        el.scrollHeight,
        el.clientHeight,
        footer.bottom,
        el.getBoundingClientRect().bottom,
      ] as const;
    });
    assert(fit[0] <= fit[1] && fit[2] <= fit[3]);
    await page.evaluate((k) => {
      const put = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (k === key) throw new DOMException('blocked', 'QuotaExceededError');
        return put.call(this, key, value);
      };
    }, VIEW_KEY);
    await click('near');
    assert(await choice('near').isChecked());
    assert.deepEqual(await saved(), far);
    const denied = await page.locator('.settings-menu footer [role=status]').innerText();
    assert.match(denied, gl ? /Session only/ : /이번|임시|저장 불가/);
    await open();
    assert(await choice('far').isChecked());
    await page.locator('.reset-settings').click();
    assert.deepEqual(await saved(), { mode: 'chase', fov: 64 });
    assert(await choice('near').isChecked());
    await click('far');
    await page.locator('.settings-menu footer button:last-child').click();
    await clickDrive(page);
    await page.locator('.drive-meter .meter-digits').waitFor();
    await page.keyboard.press('i');
    await page.locator('.meter-digits').waitFor({ state: 'hidden' });
    const hidden = await saved();
    assert.deepEqual(hidden, { mode: 'chase', fov: 64, farChase: true, hideMeter: true });
    await page.keyboard.press('i');
    await page.locator('.meter-digits').waitFor();
    for (const mode of ['hood', 'cockpit', 'chase']) {
      await page.keyboard.press('v');
      await page.locator('.view-notice[data-view="' + mode + '"]').waitFor();
      assert.deepEqual(await saved(), { mode, fov: 64, farChase: true });
    }
    await capture('far');
    await open();
    await click('near');
    await page.locator('.settings-menu footer button:last-child').click();
    await clickDrive(page);
    await page.locator('.drive-meter .meter-digits').waitFor();
    assert.deepEqual(await saved(), { mode: 'chase', fov: 64 });
    await capture('near');
    assert.deepEqual(errors, []);
    writeFileSync(
      join(to, name + '.json'),
      JSON.stringify(
        { name, labels, fit, denied, far, hidden, reset: await saved(), shots, errors },
        null,
        2,
      ) + '\n',
    );
    console.log(name, 'restore, blocked, reset, I + V, session', labels);
  } catch (e) {
    console.error(await page.locator('body').innerText(), errors);
    await capture('error');
    throw e;
  } finally {
    await page.close();
  }
});
