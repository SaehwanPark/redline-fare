import assert from 'node:assert/strict';
import { levels } from '../../src/shared/circuit/difficulty';
import { arenaTest } from './arena';
import { rest, waitFor } from '../legends/browser-input';

await arenaTest(
  'battle',
  async ({ page, nav, pad, keys, button, select, shot, throttle, fits }, i, en) => {
    const saved = () => page.evaluate(() => localStorage.getItem('drive-lets-drive:circuit:v1'));
    const initial = await saved();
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
    assert.equal(await page.inputValue('.ct-level'), 'Pro');
    assert.equal(await page.inputValue('.ct-format'), 'oneMake');
    const n = i + (en ? 3 : 0);
    const format = [0, 1, 2, 2, 3, 2][n]!;
    const difficulty = [2, 0, 1, 3, 1, 2][n]!;
    await select('.ct-format', format);
    await select('.ct-level', difficulty);
    const level = levels[difficulty]!;
    if (format === 1) assert.match(await page.innerText('.ct-rules'), /Sport/);
    if (format === 2) {
      await select('.ct-opponent-car', n === 5 ? 10 : 2);
      if (n !== 5) {
        await select('.ct-opponent-mode', 0);
        await select('[data-slot=tires]', 2);
        await select('[data-slot=brakes]', 1);
      } else {
        assert.equal(await page.locator('.ct-opponent-mode').count(), 0);
        await select('.ct-rule + .ct-selects label:first-child select', 12);
      }
    }
    if (format === 3) await button('.ct-draw button');
    const draw = await page.locator('.ct-draw').allInnerTexts();
    const pair = await page.locator('.ct-pair-cars strong').allInnerTexts();
    assert.equal(pair.length, 2);
    if (!format) assert.equal(pair[1], pair[0]);
    if (format === 3) assert.notEqual(pair[1], pair[0]);
    await shot('menu');
    await fits('.ct-menu');
    await nav.launch();
    assert((await page.innerText('.ct-clock')).includes(rule));
    assert.equal(await page.locator('.ct-clock [role=alert]').count(), 0);
    const expected = pair[1] + ' · ' + level;
    assert((await page.innerText('.ct-duel-clock')).includes(expected));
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
    assert((await page.innerText('.ct-duel-clock')).includes(expected));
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
    assert.deepEqual(await page.locator('.ct-pair-cars strong').allInnerTexts(), pair);
    assert.deepEqual(await page.locator('.ct-draw').allInnerTexts(), draw);
    assert.equal(await page.inputValue('.ct-level'), level);
    assert.equal(await saved(), initial);
    if (pad) {
      await button('.ct-battle');
      await nav.press(14);
    } else await button('.ct-disciplines button:first-of-type');
    await waitFor(page, '.ct-menu:not(.ct-match)');
    assert.equal(
      await page.inputValue('.ct-selects label:first-child select'),
      en ? ['one', 'evo', 'idr'][i] : 'ff_compact',
    );
    assert.equal(await saved(), initial);
    return { route, leader, rule, reason, level, format, pair, draw };
  },
);
