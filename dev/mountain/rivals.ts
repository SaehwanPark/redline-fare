import assert from 'node:assert/strict';
import { lab } from './lab';
import type {} from './rival-probe';

const { page, url, errors, close } = await lab(false, false, 'rival');
page.setDefaultTimeout(14000);
const slot = 'drive-lets-drive:mountain-rivals:v1';
async function menu() {
  await page.goto(url);
  await page.locator('.title-pass').waitFor();
  await page.keyboard.press('h');
  await page.locator('.mp-rule').selectOption('rival');
  await page.locator('fieldset:not([disabled]) .mp-opponent').waitFor();
}
const shot = (name: string) =>
  page.screenshot({ path: 'artifacts/mountain/rival-' + name + '.png' });
try {
  await menu();
  await page.locator('.mp-car').selectOption('gc8');
  await page.locator('.mp-opponent').selectOption('evo6');
  await shot('choose');
  const other = () =>
    page.evaluate(
      async (k) => [
        Object.keys(localStorage)
          .filter((x) => x !== k)
          .sort()
          .map((x) => [x, localStorage.getItem(x)]),
        JSON.stringify(sessionStorage),
        await indexedDB.databases(),
      ],
      slot,
    );
  const initial = await other();
  const score = [0, 0];
  for (let i = 0; i < 4; i++) {
    if (i === 2) {
      await menu();
      await shot('resume');
      assert.equal(await page.locator('.mp-car').inputValue(), 'gc8');
      assert.equal(await page.locator('.mp-opponent').inputValue(), 'evo6');
      assert(
        (await page.locator('.mp-car').isDisabled()) &&
          (await page.locator('.mp-opponent').isDisabled()),
      );
      assert.match(await page.locator('.mp-go').innerText(), /3\/4/);
    }
    await page.locator(i % 2 === 0 ? '.mp-go' : '.mp-next').press('Enter');
    await page.locator('.mp-tip').waitFor();
    if (i === 0) await shot('start');
    const r = await page.evaluate(() => window.driveLeg());
    console.log(i + 1, r.leader, r.direction, r.decision, r.winner, r.ticks, r.ends);
    assert.equal(r.leader, 1 - (i % 2));
    assert.equal(r.direction, i < 2 ? 'forward' : 'reverse');
    assert.deepEqual(r.cars, ['gc8', 'evo6']);
    assert(r.rule === 'breakaway' && r.round === 1 && r.ends.every((t) => t > 0));
    assert(['breakaway', 'pass', 'swap'].includes(r.decision));
    if (r.winner >= 0) score[r.winner]!++;
    assert.equal(await page.locator('.mp-tally b').textContent(), score.join(' – '));
    const history = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).results, slot);
    assert.equal(history.length, i + 1);
    assert.deepEqual(history[i], { decision: r.decision, winner: r.winner });
    assert.deepEqual(await other(), initial);
    if (i === 3)
      assert.equal(
        await page.locator('.mp-verdict h1').innerText(),
        score[0] === score[1] ? '종합 무승부' : score[0]! > score[1]! ? '종합 승리' : '종합 패배',
      );
  }
  await shot('result');
  await page.keyboard.press('Escape');
  await page.locator('.mp-series').waitFor();
  assert.deepEqual(errors, []);
  console.log('4 legs, reloaded, score', score);
} finally {
  await close();
}
