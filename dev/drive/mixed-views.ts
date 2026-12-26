import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { lab, capture } from './lab';
import { inspect, intersect } from './regions';
import { carName, carGroup, fleet } from '../../src/shared/fleet';
import { chooseGrid, checkField, mixedField } from './mixed-fields';

const site = await lab();
const phase = '57c/views',
  dir = 'artifacts/drive/' + phase,
  quick = process.argv.includes('--quick');
mkdirSync(dir, { recursive: true });
const rows = [];
try {
  for (const gl of quick ? [false] : [false, true])
    for (const scenario of ['pass', 'battle', 'grid']) {
      const pass = scenario === 'pass',
        race = scenario === 'grid',
        kind = pass ? 'mp' : 'ct',
        route = 'mix-gp-8';
      const en = gl !== race;
      const page = await site.open(gl, en);
      const player = pass ? 'evo' : 'r32',
        opponent = pass ? 'r32' : 'evo';
      const prefix = scenario + '-' + (gl ? 'gl' : 'gpu');
      const own = page.locator(pass ? '.mp-car' : '.ct-setup select[title]').first();
      const ai = page.locator(pass ? '.mp-opponent' : '.ct-opponent-car');
      const filters = page.locator('.' + kind + '-roster button');
      try {
        for (const reload of [false, true]) {
          if (reload) {
            await page.reload();
            await page.locator('.title-pass').waitFor();
          }
          await page.keyboard.press(pass ? 'h' : 'c');
          if (pass) await page.locator('.mp-rule').selectOption('classic');
          else if (!race) await page.locator('.ct-battle').click();
          else if (reload) await page.locator('.ct-race').click();
          else await chooseGrid(page, route);
          if (!reload) {
            assert.equal(await filters.count(), 4);
            for (const [index, group] of ['all', 'road', 'sports', 'legends'].entries()) {
              await filters.nth(index).click();
              const choices = await own
                .locator('option')
                .evaluateAll((items) =>
                  items.map((e) => [(e as HTMLOptionElement).value, e.textContent]),
                );
              const pool = fleet.filter((id) => group === 'all' || carGroup(id) === group);
              assert.deepEqual(choices.sort(), pool.map((c) => [c, carName(c)]).sort());
              await own.selectOption(['ff_compact', 'rr_classic', 'r32', 'evo'][index]!);
            }
            for (const index of [1, 2, 3, pass ? 3 : 2, 0]) {
              await filters.nth(index).click();
              assert.equal(await own.inputValue(), [player, 'rr_classic', 'r32', 'evo'][index]);
            }
            if (!race) {
              if (!pass) await page.locator('.ct-format').selectOption('open');
              assert.equal(await ai.locator('option').count(), 18 + Number(pass));
              await ai.selectOption(opponent);
            }
            await page.locator('.guide-mode').selectOption('detail');
          }
          assert.equal(await own.inputValue(), player);
          const expected = race ? mixedField(route).roster : [player, opponent];
          if (race) {
            for (let i = 1; i < expected.length; i++)
              assert.equal(await page.locator('#entry-' + i).inputValue(), expected[i]);
          } else assert.equal(await ai.inputValue(), opponent);
          assert(
            await filters.evaluateAll((buttons) =>
              buttons.every((b) => b.scrollWidth <= b.clientWidth + 1),
            ),
          );
          await page.screenshot({
            path: dir + '/' + prefix + (reload ? '-restore' : '-menu') + '.jpg',
          });
          await page.locator('.' + kind + '-go').click();
          if (race) await checkField(page, route);
          else await page.locator('.ct-duel-clock').waitFor();
          const actual = await page.evaluate(
            (race) =>
              (race ? window.driveRace : window.driveBattle).field.cars.map(
                ({ spec }) => spec.track?.model ?? spec.mountain?.id ?? spec.id,
              ),
            race,
          );
          assert.deepEqual(actual, expected);
          console.log(prefix, reload ? 'restore' : 'menu', actual.join(','));
        }
        for (const width of quick ? [800] : [800, 1440, 1920]) {
          await page.setViewportSize({
            width,
            height: width === 800 ? 500 : width === 1440 ? 900 : 1080,
          });
          for (const night of [false, true]) {
            const stem = prefix + '-' + width + (night ? '-night' : '-day');
            await page.evaluate(
              ({ night, hood }) => {
                const { renderer, draw } = window.driveHooks;
                renderer.circuitTime = night ? 'late_night' : 'midday';
                renderer['lightStage'] = undefined;
                renderer.hoodView = hood;
                draw(false);
              },
              { night, hood: gl !== night },
            );
            await page.waitForTimeout(260);
            const data = await capture(page, phase, stem, [
              '.route-map',
              '.ct-clock',
              '.ct-banner>div',
              '.corner-call',
              '.drive-meter',
              '.ct-radio',
              '.ct-tools',
              '.mp-tools',
            ]);
            assert(data.boxes[0] && data.boxes[1] && data.boxes[4]);
            const { pixels } = inspect(dir, stem);
            const boxes = data.boxes.filter((b) => !!b);
            for (const [i, b] of boxes.entries()) {
              if (!b.query.includes('tools'))
                assert.deepEqual(pixels(b), { player: 0, ai: 0 }, stem + ' ' + b.query);
              for (const other of boxes.slice(i + 1))
                assert(!intersect(b, other), stem + ' ' + b.query + '/' + other.query);
            }
            rows.push({ stem, ...data, cars: pixels() });
          }
        }
      } catch (e) {
        await page.screenshot({ path: dir + '/' + prefix + '-error.jpg' });
        throw e;
      } finally {
        await page.close();
      }
    }
  if (!quick) writeFileSync(dir + '/views.json.gz', gzipSync(JSON.stringify(rows)));
  console.log(rows.length, 'frames');
} finally {
  await site.close();
}
