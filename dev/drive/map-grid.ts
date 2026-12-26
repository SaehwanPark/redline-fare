import type { CornerGuide } from '../../src/shared/circuit/guide';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { lab, capture } from './lab';
import { courseProbe } from './map-circuit-probe';
import { mapProbe } from './map-probe';
import { inspect, intersect } from './regions';

const site = await lab([mapProbe, courseProbe]);
const dir = 'artifacts/drive/54b';
mkdirSync(dir, { recursive: true });
const quick = process.argv.includes('--quick');
const rows = [];
try {
  for (const gl of quick ? [false] : [false, true])
    for (const [index, id] of ['gp', 'north', 'south'].entries()) {
      if (quick && index) continue;
      const page = await site.open(gl, gl !== (index === 1));
      await page.keyboard.press('c');
      await page.locator('.ct-routes button').nth(index).click();
      await page.locator('.ct-race').click();
      await page.locator('.ct-count').selectOption('8');
      await page.locator('.ct-place').selectOption('back');
      await page.locator('.guide-mode').selectOption('detail');
      await page.locator('.ct-go').click();
      await page.locator('.ct-race-clock').waitFor();
      for (const bend of [false, true]) {
        if (bend)
          await page.evaluate(() => {
            const game = window.driveRace,
              h = window.driveHooks;
            const { field } = game,
              me = field.cars[0]!;
            while (game.countdown || game.ticks < 60)
              window.driveStep(me.driver.drive(field.cars, 0));
            const guide = h.renderer.guide as CornerGuide;
            const target = guide['corners'].find((i) => i > 60 && guide.limits[i]! < 23)!;
            // Stage eight cars approaching a turn. Keep the countdown's
            // final message visible as the most crowded possible overlay.
            for (let slot = 0; slot < 8; slot++) {
              const car = field.cars[slot]!,
                j = target - 24 + Math.max(0, slot - 2) * 3;
              field['physics'].stage(
                slot,
                j,
                slot === 0 ? 0 : slot === 1 ? 2.45 : slot === 2 ? -2.45 : slot % 2 ? 1.35 : -1.35,
                32,
              );
              car.loc.update(car.state.position, j);
            }
            window.courseProbe.clock.loc.update(me.state.position, me.loc.index);
            h.renderer.resetVisuals(me.state);
          });
        for (const width of quick ? [800] : [800, 1440, 1920]) {
          await page.setViewportSize({
            width,
            height: width === 800 ? 500 : width === 1440 ? 900 : 1080,
          });
          for (const night of [false, true]) {
            const stem = [
              id,
              gl ? 'gl' : 'gpu',
              width,
              night ? 'night' : 'day',
              bend ? 'corner' : 'grid',
            ].join('-');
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
            await page.waitForTimeout(320);
            const data = await capture(page, '54b', stem, [
              '.route-map',
              '.ct-clock',
              '.ct-banner>div',
              '.corner-call',
              '.drive-meter',
              '.ct-hint',
              '.ct-tools',
              '.ct-radio',
            ]);
            const badges = await page.evaluate(() => {
              const m = window.mapMarkers!;
              const c = document.querySelector<HTMLCanvasElement>('.route-map canvas')!;
              const ctx = c.getContext('2d')!;
              return Array.from(m.id.subarray(0, m.count), (id, i) => {
                const x = m.labelX[i]!,
                  y = m.labelY[i]!;
                const d = ctx.getImageData(x * 2 - 13, y * 2 - 13, 26, 26).data;
                let text = 0,
                  fill = 0;
                for (let j = 0; j < d.length; j += 4) {
                  if (d[j] === 10 && d[j + 1] === 25 && d[j + 2] === 46) text++;
                  if (d[j] === 255 && d[j + 1] === 154 && d[j + 2] === 103) fill++;
                }
                return { x, y, text, fill, id, edge: m.edge[i] };
              });
            });
            const { pixels } = inspect(dir, stem);
            const details = stem + ' ' + JSON.stringify({ badges, boxes: data.boxes });
            const boxes = data.boxes.filter((b) => !!b);
            assert(
              badges.length === 7 &&
                badges.every((b, i) => b.id === i + 1 && b.text > 10 && b.fill > 50),
              details,
            );
            assert(
              data.boxes[0] &&
                data.boxes[1] &&
                data.boxes[2] &&
                (!bend || (data.boxes[3] && /양쪽|Both sides/.test(data.boxes.at(-1)?.text ?? ''))),
              details,
            );
            for (const [i, b] of boxes.entries()) {
              if (!b.query.includes('hint') && !b.query.includes('tools'))
                assert.deepEqual(pixels(b), { player: 0, ai: 0 }, details + ' ' + b.query);
              for (const other of boxes.slice(i + 1))
                assert(!intersect(b, other), details + ' ' + b.query + ' / ' + other.query);
            }
            rows.push({ stem, ...data, badges, map: pixels(data.boxes[0]!), total: pixels() });
          }
        }
      }
      await page.close();
    }
  if (!quick) writeFileSync(dir + '/grid.json.gz', gzipSync(JSON.stringify(rows)));
  console.log(rows.length, 'frames,', rows.length * 7, 'numbered badges');
} finally {
  await site.close();
}
