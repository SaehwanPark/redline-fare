import assert from 'node:assert/strict';
import { arenaTest } from './arena';
import { rest, waitFor } from '../legends/browser-input';
import { gridSizes, models, formats, starts, positions } from '../../src/shared/circuit/grid';
import { levels } from '../../src/shared/circuit/difficulty';

await arenaTest(
  'grid',
  async ({ page, nav, pad, keys, button, select, shot, throttle, fits }, i, en) => {
    if (pad) for (const b of [13, 12, 12, 14]) await nav.press(b);
    else await button('.ct-race');
    await waitFor(page, '.ct-count');
    const index = en ? i + 3 : i;
    const count = gridSizes.at(-1)!;
    const level = [3, 0, 1, 2, 3, 0][index]!;
    const format = [2, 0, 1, 2, 1, 0][index]!;
    const start = en || i === 0 ? 1 : 0;
    const position = [2, 2, 3, 0, 1, 2][index]!;
    await select('.ct-count', gridSizes.length - 1);
    await select('.ct-level', level);
    await select('.ct-format', format);
    await select('.ct-start-type', start);
    await select('.ct-place', position);
    if (format === 2) {
      await select('#entry-1', en ? 1 : 12);
      assert.equal(await page.inputValue('#entry-1'), models[en ? 1 : 12]);
      assert.equal(await page.locator('.ct-entry-list select').count(), count - 1);
    } else if (format === 1) {
      assert.equal(await page.locator('.ct-entry-list strong').count(), count);
      assert.match(await page.innerText('.ct-entry-list'), /±5%/);
    }
    const place = Number((await page.innerText('.ct-grid-title')).match(/P(\d+)/)![1]);
    assert(place >= 1 && place <= count);
    assert.equal(await page.locator('.ct-grid-laps button').count(), 5);
    await fits('.ct-menu');
    await shot('menu');
    await nav.launch();
    assert.match(
      await page.innerText('.ct-race-clock'),
      new RegExp('P' + place + '\\s*/\\s*' + count),
    );
    await throttle(55);
    const mode = en || format === 1 ? 'Sport' : 'Comfort';
    assert((await page.innerText('.ct-speed')).includes(mode));
    const kmh = Number(await page.innerText('.ct-speed strong'));
    assert(start ? kmh > 38 && kmh < 49 : kmh === 0);
    assert.equal(await page.locator('.ct-clock [role=alert]').count(), i === 2 ? 1 : 0);
    await shot('start');
    await throttle(190);
    assert.equal(await page.locator('.ct-ghost,.ct-sectors,.ct-hint').count(), 0);
    await nav.pause();
    await fits('.ct-stop');
    await button('.ct-race-retry');
    await rest(page);
    assert.match(
      await page.innerText('.ct-race-clock'),
      new RegExp('P' + place + '\\s*/\\s*' + count),
    );
    await throttle(200);
    await nav.pause();
    await button('.ct-retire');
    await waitFor(page, '.ct-result');
    await fits('.ct-stop');
    assert.equal(await page.locator('.ct-finish tbody tr').count(), count);
    await shot('retire');
    if (pad) await nav.press(1);
    else if (keys) await page.keyboard.press('Escape');
    else await page.click('.ct-leave');
    await waitFor(page, '.ct-format');
    assert.equal(await page.inputValue('.ct-level'), levels[level]);
    assert.equal(await page.inputValue('.ct-format'), formats[format]);
    assert.equal(await page.inputValue('.ct-count'), String(count));
    if (format === 2) assert.equal(await page.inputValue('#entry-1'), models[en ? 1 : 12]);
    const original = await page.evaluate(
      () => JSON.parse(localStorage.getItem('drive-lets-drive:circuit:v1')!).mode,
    );
    assert.equal(original, 'Comfort');
    return {
      mode,
      original,
      count,
      level: levels[level],
      format: formats[format],
      position: positions[position],
      start: starts[start],
      place,
      kmh,
    };
  },
);
