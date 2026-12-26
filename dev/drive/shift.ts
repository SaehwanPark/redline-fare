import assert from 'node:assert/strict';
import { chromeBuild } from '../browser/production';
import { installDrawCounter } from '../browser/draw-calls';
import { SETTINGS_KEY } from '../../src/settings-store';

// Read actual production telemetry separately from the layout boundary values.
await chromeBuild(async (browser, url, gl) => {
  for (const model of ['idr', 'one', 'ff_compact']) {
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    page.setDefaultTimeout(18000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(installDrawCounter, gl);
    await page.addInitScript(
      ({ model, key, gl }) => {
        localStorage.setItem(key, JSON.stringify({ muted: true, language: gl ? 'en' : 'ko' }));
        localStorage.setItem(
          'drive-lets-drive:circuit:v1',
          JSON.stringify({
            id: 'gp',
            group: model === 'ff_compact' ? 'road' : 'legends',
            legend: model,
            car: model,
            time: 'late_night',
          }),
        );
      },
      { model, key: SETTINGS_KEY, gl },
    );
    await page.goto(url);
    await page.locator('.title-pass').waitFor();
    await page.keyboard.press('c');
    // All three cars start on the timing straight, clear of the final turn.
    await page.locator('.ct-race').click();
    await page.locator('.ct-count').selectOption('2');
    await page.locator('.ct-place').selectOption({ index: 0 });
    await page.locator('.ct-go').click();
    await page.locator('.ct-speed').waitFor();
    await page.keyboard.down('w');
    await page.waitForFunction((ev) => {
      const speed = Number(document.querySelector('.meter-digits')?.textContent);
      const gear = document.querySelector('.hud-gear')?.textContent;
      return speed >= 38 && (ev ? gear === 'D' : Number(gear) > 1);
    }, model === 'idr');
    await page.keyboard.up('w');
    const sample = await page.evaluate(() => ({
      speed: document.querySelector('.meter-digits')!.textContent,
      gear: document.querySelector('.hud-gear')!.textContent,
      rpm: document.querySelector('.meter-rpm')!.textContent!,
      level: Number(document.querySelector('.hud-rpm-track')!.getAttribute('aria-valuenow')),
    }));
    assert.equal(sample.rpm.includes('EV'), model === 'idr');
    assert(parseInt(sample.rpm) > 0 && sample.level > 0 && sample.level <= 100);
    assert.deepEqual(errors, []);
    console.log(gl ? 'gl' : 'gpu', model, sample);
    await page.close();
  }
});
