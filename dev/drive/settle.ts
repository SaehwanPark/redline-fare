import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { competitionKeys } from '../../src/competition-store';
import { lab, capture } from './lab';

const site = await lab();
const read = (page: Page) =>
  page.evaluate((keys) => keys.map((k) => localStorage.getItem(k)), competitionKeys);
async function finish(page: Page, tick: number, partial: boolean) {
  await page.evaluate(
    ({ tick, partial }) => {
      const { board, progress } = window.driveRace;
      for (const [slot, p] of progress.entries()) {
        if (partial && slot > 0) continue;
        p.completed = board.laps;
        p.finish = tick + slot * 10;
      }
      window.driveRace.countdown = 0;
      window.driveRace.ticks = tick;
      board.update();
      window.driveHooks.draw(false);
    },
    { tick, partial },
  );
}
async function series(gl: boolean) {
  const page = await site.open(gl, gl);
  async function enter() {
    await page.keyboard.press('c');
    await page.locator('.ct-events-link').click();
    await page.locator('.ct-standings').waitFor();
  }
  async function start() {
    await page.locator('.ct-events .ct-go').click();
    await page.locator('.ct-race-clock').waitFor();
  }
  await enter();
  for (let heat = 1; heat <= 3; heat++) {
    const before = await read(page);
    await start();
    await finish(page, heat * 30000, true);
    await page.locator('.ct-result .ct-leave').waitFor();
    await page.keyboard.press('r');
    assert.equal(await page.locator('.ct-cup-score,.ct-result .ct-go').count(), 0);
    assert.deepEqual(await read(page), before);
    await page.locator('.ct-result .ct-leave').click();
    await page.locator('.ct-standings').waitFor();
    assert.deepEqual(await read(page), before);
    await start();
    await finish(page, heat * 30000, true);
    await page.reload();
    await page.locator('.title-pass').waitFor();
    await enter();
    assert.deepEqual(await read(page), before);
    await start();
    await finish(page, heat * 30000, true);
    await page.waitForFunction(() => window.driveRace.ticks > window.driveRace.progress[0]!.finish);
    await finish(page, heat * 30000, false);
    const score = page.locator('.ct-cup-score');
    await score.waitFor();
    assert.match(await score.innerText(), new RegExp('P1 · ' + heat * 10 + ' '));
    const after = await read(page);
    assert.notDeepEqual(after, before);
    await page.evaluate(() => {
      for (let i = 0; i < 10; i++) window.driveHooks.draw(false);
    });
    assert.deepEqual(await read(page), after);
    await page.locator('.ct-result .ct-leave').click();
    await page.locator('.ct-standings').waitFor();
    assert.deepEqual(await read(page), after);
  }
  console.log(gl ? 'gl' : 'gpu', '3 heats, 3 discards, 3 reloads, 30 points');
  await page.close();
}
try {
  for (const gl of [false, true]) {
    for (const night of [false, true]) {
      const en = gl !== night;
      const page = await site.open(gl, en, 800, { waitForFinish: true });
      await page.keyboard.press('c');
      await page.locator('.ct-race').click();
      await page.locator('.ct-count').selectOption('8');
      await page
        .locator('select:has(option[value=late_night])')
        .selectOption(night ? 'late_night' : 'midday');
      await page.locator('.ct-go').click();
      await page.locator('.ct-race-clock').waitFor();
      await page.evaluate(() => {
        const game = window.driveRace;
        const me = game.field.cars[0]!;
        while (game.countdown || game.ticks < 60)
          window.driveStep(me.driver.drive(game.field.cars, 0));
      });
      await finish(page, 40000, true);
      await page.waitForFunction(() => !!window.driveHooks.renderer.spectator);
      for (const state of ['watch', 'pending', 'final']) {
        if (state === 'pending') {
          await page.keyboard.press('Enter');
          await page.locator('.ct-result').waitFor();
          await page.evaluate(() => {
            const advance = window.driveHooks.settle!;
            window.driveHooks.settle = () =>
              window.driveRace.progress[0]!.finish > 0 ? false : advance();
          });
          assert.deepEqual(
            await page.locator('.ct-finish tbody td:first-child').allTextContents(),
            ['1', ...Array(7).fill('–')],
          );
          assert.match(
            await page.locator('.ct-result').innerText(),
            en ? /Calculating/ : /계산 중/,
          );
        }
        if (state === 'final') {
          await finish(page, 40000, false);
          await page.locator('.ct-result .ct-go').waitFor();
          assert.deepEqual(
            await page.locator('.ct-finish tbody td:first-child').allTextContents(),
            ['1', '2', '3', '4', '5', '6', '7', '8'],
          );
        }
        const id = [gl ? 'gl' : 'gpu', night ? 'night' : 'day', state].join('-');
        for (const width of [800, 1440, 1920]) {
          await page.setViewportSize({
            width,
            height: width === 800 ? 500 : width === 1440 ? 900 : 1080,
          });
          await page.evaluate(
            (hood) => {
              window.driveHooks.renderer.hoodView = hood;
              window.dispatchEvent(new Event('resize'));
            },
            width === 1440 || (width === 800 && en),
          );
          const data = await capture(
            page,
            '52b',
            id + '-' + width,
            state === 'watch'
              ? ['.ct-banner', '.ct-race-clock', '.ct-speed']
              : ['.ct-result h2', '.ct-finish', '.ct-result .ct-leave'],
          );
          assert(data.calls <= 100);
          assert.match(data.boxes[0]!.text, /P1/);
        }
      }
      await page.locator('.ct-result .ct-go').click();
      await page.keyboard.press('Escape');
      await page.locator('.ct-retire').click();
      await page.waitForFunction(
        () => window.driveRace.ticks > 0 && window.driveRace.progress[0]!.fault === 'retire',
      );
      await page.locator('.ct-result .ct-leave').click();
      await page.locator('.ct-count').waitFor();
      await page.close();
    }
    await series(gl);
  }
} finally {
  await site.close();
}
