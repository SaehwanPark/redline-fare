import assert from 'node:assert/strict';
import { arenaTest } from './arena';
import { rest, waitFor } from '../legends/browser-input';
import { models } from '../../src/shared/circuit/grid';

await arenaTest(
  'events',
  async ({ page, nav, pad, button, select, shot, throttle, fits }, i, en) => {
    const solo = () => page.evaluate(() => localStorage.getItem('drive-lets-drive:circuit:v1'));
    const before = await solo();
    if (i === 2)
      await page.evaluate(() => {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) {
          if (k.startsWith('drive-lets-drive:competition:') && !sessionStorage.getItem('allow'))
            throw new DOMException('Full', 'QuotaExceededError');
          set.call(this, k, v);
        };
      });
    await fits('.ct-menu');
    await shot('entry');
    await button('.ct-events-link');
    await waitFor(page, '.ct-standings');
    const model = en ? [10, 11, 12][i]! : [0, 2, 7][i]!;
    await select('.ct-crown-car', model);
    assert.equal(await page.inputValue('.ct-crown-car'), models[model]);
    assert.equal(await page.locator('.ct-crown-car option').count(), models.length);
    await fits('.ct-menu');
    await shot('series');
    await nav.launch();
    assert.match(await page.innerText('.ct-clock'), /Triple Crown.*1\s*\/\s*3/s);
    await throttle(216);
    await nav.pause();
    await button('.ct-race-retry');
    await rest(page);
    assert.equal(await page.innerText('.ct-countdown'), '3');
    await throttle(216);
    await nav.pause();
    await button('.ct-retire');
    await waitFor(page, '.ct-cup-score');
    await fits('.ct-stop');
    const score = await page.innerText('.ct-cup-score');
    assert.match(score, /\+0.*P4/);
    assert.equal(await page.locator('.ct-not-saved').count(), i === 2 ? 1 : 0);
    await shot('retired');
    await button('.ct-result .ct-leave');
    await waitFor(page, '.ct-standings');
    assert.match(await page.innerText('.ct-event-card h2'), /Südschleife/);
    assert.match(await page.innerText('.ct-standings .ct-own'), /DNF/);
    await fits('.ct-menu');
    await shot('scores');
    await button('.ct-reset-cup');
    await waitFor(page, '.ct-cancel');
    await button('.ct-cancel');
    assert.match(await page.innerText('.ct-standings .ct-own'), /DNF/);
    if (pad) await nav.press(15);
    else await button('.ct-tab-rivals');
    await waitFor(page, '.ct-rival-list');
    assert.equal(await page.locator('.ct-rival-list button:disabled').count(), 4);
    if (!en) {
      if (pad) {
        await nav.press(13);
        await nav.press(13);
        await nav.press(14);
      } else await button('.ct-leader button:first-child');
    }
    assert.equal(
      await page.getAttribute('.ct-leader button:first-child', 'aria-pressed'),
      String(!en),
    );
    await fits('.ct-menu');
    await shot('rivals');
    await nav.launch();
    await throttle(340);
    assert.match(await page.innerText('.ct-clock'), /Mara/);
    await shot('battle');
    await nav.pause();
    await button('.ct-retire');
    await waitFor(page, '.ct-result');
    await fits('.ct-stop');
    await nav.retry();
    await throttle(315);
    await nav.pause();
    await button('.ct-retire');
    await waitFor(page, '.ct-result');
    assert.equal(await page.locator('.ct-unlocked').count(), 0);
    await button('.ct-result .ct-leave');
    await waitFor(page, '.ct-rival-list');
    await fits('.ct-menu');
    assert.equal(await page.locator('.ct-rival-list button:disabled').count(), 4);
    assert.match(await page.innerText('.ct-event-card'), /패배|loss/);
    await button('.ct-event-back');
    await waitFor(page, '.ct-events-link');
    await button('.ct-events-link');
    await waitFor(page, '.ct-standings');
    assert.match(await page.innerText('.ct-standings .ct-own'), /DNF/);
    assert.equal(await page.locator('.ct-saving[role=alert]').count(), i === 2 ? 1 : 0);
    const saved = await page.evaluate(
      () =>
        Object.keys(localStorage).filter((k) => k.startsWith('drive-lets-drive:competition:'))
          .length,
    );
    assert.equal(saved, i === 2 ? 0 : 2);
    if (i === 2) {
      await button('.ct-save-again');
      assert.equal(await page.locator('.ct-saving[role=alert]').count(), 1);
      await page.evaluate(() => sessionStorage.setItem('allow', 'yes'));
      await button('.ct-save-again');
      assert.equal(await page.locator('.ct-saving[role=alert]').count(), 0);
      await page.reload();
      await nav.enter();
      await button('.ct-events-link');
      await waitFor(page, '.ct-standings');
      assert.match(await page.innerText('.ct-standings .ct-own'), /DNF/);
      assert.match(await page.innerText('.ct-event-card h2'), /Südschleife/);
      await button('.ct-tab-rivals');
      assert.match(await page.innerText('.ct-event-card'), /패배|loss/);
    }
    assert.equal(await solo(), before);
    await button('.ct-event-back');
    return { model: models[model], score, leader: en ? 1 : 0, saved, retried: i === 2 };
  },
);
