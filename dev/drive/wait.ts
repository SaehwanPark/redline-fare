import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { lab, capture } from './lab';
const folder = process.argv.includes('--brand') ? '61c/results' : '52a';
mkdirSync('artifacts/drive/' + folder, { recursive: true });
const site = await lab();
try {
  for (const gl of [false, true])
    for (const mountain of [false, true]) {
      const en = gl !== mountain;
      const page = await site.open(gl, en);
      const settings = page.getByRole('button', { name: en ? 'Settings' : '설정', exact: true });
      const wait = page.locator('[name=waitForFinish]');
      const time = mountain ? 'late_night' : 'midday';
      const id = (gl ? 'gl' : 'gpu') + '-' + time;
      const menu = mountain ? '.mp-go' : '.ct-go';
      await settings.click();
      assert(!(await wait.isChecked()));
      await wait.check();
      await page.reload();
      await settings.click();
      assert(await wait.isChecked());
      for (const width of [800, 1440, 1920]) {
        await page.setViewportSize({
          width,
          height: width === 800 ? 500 : width === 1440 ? 900 : 1080,
        });
        await page.screenshot({
          path: 'artifacts/drive/' + folder + '/' + id + '-' + width + '-settings.jpg',
        });
      }
      await page.setViewportSize({ width: 800, height: 500 });
      for (const on of [true, false]) {
        if (!on) {
          await page.reload();
          await settings.click();
          await page.locator('.reset-settings').click();
          assert(!(await wait.isChecked()));
        }
        await page.keyboard.press('Escape');
        await page.keyboard.press(mountain ? 'h' : 'c');
        if (mountain) await page.locator('.mp-rule').selectOption('classic');
        else await page.locator('.ct-battle').click();
        await page.locator('select:has(option[value=late_night])').selectOption(time);
        await page.locator(menu).click();
        await page.locator('.ct-duel-clock').waitFor();
        await page.evaluate(() => {
          window.driveStep(
            window.driveBattle.field.cars[0]!.driver.roll(window.driveBattle.field.cars[0]!, 12),
          );
          const { judge, progress, route } = window.driveBattle;
          const end = route.to - route.from;
          const a = progress[1]!,
            b = progress[0]!;
          a.distance = end - 8;
          b.distance = end - 16;
          judge.advance(1, progress, false);
          b.distance = end;
          b.finish = 2;
          judge.advance(2, progress, false);
          window.driveHooks.draw(false);
        });
        if (on) {
          await page.keyboard.press('Escape');
          await page.locator('.ct-stop:not(.ct-result)').waitFor();
          await page.keyboard.press('Escape');
          await page.locator('.ct-stop').waitFor({ state: 'hidden' });
          assert(await page.evaluate(() => window.driveBattle.waiting));
          await page.waitForFunction(
            () => window.driveHooks.renderer.spectator === window.driveBattle.field.cars[1]!.state,
          );
          for (const width of [800, 1440, 1920]) {
            await page.setViewportSize({
              width,
              height: width === 800 ? 500 : width === 1440 ? 900 : 1080,
            });
            const check = await capture(page, folder, id + '-waiting-' + width, [
              '.ct-banner',
              '.ct-duel-clock',
              '.mp-speed,.ct-speed',
            ]);
            assert(check.calls <= 100);
            assert.match(check.boxes[0]!.text, /관전|Watching/);
          }
          await page.keyboard.press('r');
        }
        await page.locator('.ct-result').waitFor();
        if (process.argv.includes('--brand')) {
          const dialog = page.locator('.ct-result [role=dialog]');
          const headline = await dialog.locator('h2').innerText();
          assert.equal(await dialog.getAttribute('aria-label'), headline);
          assert.match(await dialog.innerText(), en ? /pass/i : /추월/);
          assert(!(await dialog.innerText()).match(/Philadelphia|필라델피아|Broad Street/));
          for (const width of [800, 1440, 1920]) {
            await page.setViewportSize({
              width,
              height: width === 800 ? 500 : width === 1440 ? 900 : 1080,
            });
            const screen = await capture(page, folder, id + '-finish-' + Number(on) + '-' + width, [
              '.ct-result section',
              '.ct-verdict',
            ]);
            assert(screen.calls <= 100);
          }
          await page.setViewportSize({ width: 800, height: 500 });
        }
        assert.deepEqual(
          await page.evaluate(() => {
            const j = window.driveBattle.judge;
            return [j.decision, j.winner, j.decidedAt];
          }),
          ['pass', 0, 2],
        );
        await page.keyboard.press('r');
        await page.locator('.ct-result').waitFor({ state: 'hidden' });
        assert(
          await page.evaluate(
            () =>
              !window.driveBattle.waiting &&
              !window.driveHooks.renderer.spectator &&
              window.driveBattle.judge.round === 1,
          ),
        );
        await page.keyboard.press('r');
        await page.locator('.ct-result').waitFor();
        await page.keyboard.press('Escape');
        await page.locator(menu).waitFor();
      }
      await page.close();
      console.log(id, 'wait, reset, pause, result, retry, exit OK');
    }
} finally {
  await site.close();
}
