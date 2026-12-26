import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { lab, capture } from './lab';
import { inspect, intersect } from './regions';
import { carName } from '../../src/shared/fleet';

const site = await lab();
const dir = 'artifacts/drive/56a';
mkdirSync(dir, { recursive: true });
const rows = [];
const quick = process.argv.includes('--quick');
try {
  for (const gl of quick ? [false] : [false, true])
    for (const pass of [false, true])
      for (const en of quick ? [true] : [false, true]) {
        const page = await site.open(gl, en);
        const player = pass ? 'ae86' : 'one',
          opponent = pass ? 'r32' : 'evo';
        const prefix = [gl ? 'gl' : 'gpu', player, en ? 'en' : 'ko'].join('-');
        await page.keyboard.press(pass ? 'h' : 'c');
        if (pass) {
          await page.locator('.mp-rule').selectOption('classic');
          await page.locator('.mp-car').selectOption(player);
          await page.locator('.mp-opponent').selectOption(opponent);
        } else {
          await page.locator('.ct-battle').click();
          await page.locator('.ct-selects select').first().selectOption(player);
          await page.locator('.ct-format').selectOption('open');
          await page.locator('.ct-opponent-car').selectOption(opponent);
          assert.deepEqual(await page.locator('.ct-pair strong').allTextContents(), [
            carName(player),
            carName(opponent),
          ]);
          assert.deepEqual(
            await page
              .locator('.ct-pair .ct-showroom')
              .evaluateAll((c) => c.map((el) => el.getAttribute('aria-label'))),
            [carName(player), carName(opponent)],
          );
        }
        await page.screenshot({ path: dir + '/' + prefix + '-pair.jpg' });
        await page.locator(pass ? '.mp-go' : '.ct-go').click();
        await page.locator('.ct-duel-clock').waitFor();
        assert(
          (await page.locator('.ct-duel-clock').innerText()).includes(carName(opponent)),
          prefix,
        );
        for (const width of quick ? [800] : [800, 1440, 1920]) {
          await page.setViewportSize({
            width,
            height: width === 800 ? 500 : width === 1440 ? 900 : 1080,
          });
          for (const night of [false, true]) {
            const name = prefix + '-' + width + (night ? '-night' : '-day');
            await page.evaluate(
              ({ night, hood }) => {
                const { renderer, draw } = window.driveHooks;
                renderer.circuitTime = night ? 'late_night' : 'midday';
                Reflect.set(renderer, 'lightStage', undefined);
                renderer.hoodView = hood;
                draw(false);
              },
              { night, hood: gl !== en },
            );
            await page.waitForTimeout(180);
            const view = await capture(page, '56a', name, [
              '.ct-clock',
              '.route-map',
              '.drive-meter',
              '.ct-banner>div',
              '.ct-buttons',
              '.mp-tools',
            ]);
            const { pixels } = inspect(dir, name);
            const clock = view.boxes[0]!;
            assert.deepEqual(pixels(clock), { player: 0, ai: 0 }, name);
            for (const box of view.boxes.slice(1))
              if (box) assert(!intersect(box, clock), name + ' ' + box.query);
            assert(
              await page
                .locator('.ct-duel-clock')
                .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
              name,
            );
            rows.push({ name, ...view, clock: pixels(clock), cars: pixels() });
            console.log(name, view.calls);
          }
        }
        await page.setViewportSize({ width: 800, height: 500 });
        await page.keyboard.press('Escape');
        await page.locator('.ct-retire').click();
        const result = page.locator('.ct-result section');
        await result.waitFor();
        const label = await result.innerText();
        assert(label.includes(carName(player)) && label.includes(carName(opponent)), label);
        assert(
          await result.evaluate(
            (el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1,
          ),
          label,
        );
        await page.screenshot({ path: dir + '/' + prefix + '-result.jpg' });
        await page.close();
      }
  if (!quick) writeFileSync(dir + '/views.json.gz', gzipSync(JSON.stringify(rows)));
} finally {
  await site.close();
}
