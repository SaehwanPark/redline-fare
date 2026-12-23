import assert from 'node:assert/strict';
import { arenaTest } from './arena';
import { rest, waitFor } from '../legends/browser-input';

await arenaTest(
  'battle',
  async ({ page, nav, pad, keys, button, select, shot, throttle, fits }, i, en) => {
    if (pad) {
      for (const b of [13, 12, 12, 15]) await nav.press(b);
    } else await button('.ct-battle');
    await waitFor(page, '.ct-match');
    if (en) {
      if (pad) {
        await nav.press(13);
        await nav.press(13);
        await nav.press(13);
        await nav.press(15);
      } else await button('.ct-rule button:last-child');
    }
    const route = en ? 3 : i,
      leader = en ? 0 : 1;
    await select('.ct-battle-route label:first-child select', route);
    await select('.ct-battle-route label:last-child select', leader);
    const rule = en ? 'Breakaway' : 'Classic';
    assert.equal(await page.innerText('.ct-rule [aria-pressed=true]'), rule);
    await shot('menu');
    await fits('.ct-menu');
    await nav.launch();
    assert((await page.innerText('.ct-clock')).includes(rule));
    assert.equal(await page.locator('.ct-clock [role=alert]').count(), i === 2 ? 1 : 0);
    await shot('roll');
    await throttle(221);
    await shot('drive');
    assert.equal(await page.locator('.ct-ghost,.ct-sectors,.ct-hint').count(), 0);
    await nav.pause();
    await fits('.ct-stop');
    const paused = await page.innerText('.ct-duel-clock');
    await rest(page, 40);
    assert.equal(await page.innerText('.ct-duel-clock'), paused);
    if (pad) await nav.press(1);
    else if (keys) await page.keyboard.press('Escape');
    else await page.click('.ct-stop .ct-go');
    await rest(page);
    assert.equal(await page.locator('.ct-stop').count(), 0);
    await nav.pause();
    await button('.ct-retire');
    await waitFor(page, '.ct-result');
    assert.match(await page.innerText('.ct-result'), /기권|Retired/);
    await shot('retired');
    await fits('.ct-result');
    if (pad) await nav.press(3);
    else if (keys) await page.keyboard.press('r');
    else await page.click('.ct-result .ct-go');
    await rest(page);
    assert.equal(await page.locator('.ct-hint').count(), 1);
    await throttle(12);
    if (pad) await nav.press(3);
    else if (keys) await page.keyboard.press('r');
    else {
      await nav.pause();
      await button('.ct-retire');
    }
    await rest(page);
    await waitFor(page, '.ct-result');
    const reason = await page.innerText('.ct-verdict');
    assert.match(reason, i === 2 ? /기권|Retired/ : /복구|Recovery/);
    if (pad) await nav.press(1);
    else if (keys) await page.keyboard.press('Escape');
    else await page.click('.ct-leave');
    await waitFor(page, '.ct-match');
    return { route, leader, rule, reason };
  },
);
