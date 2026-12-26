import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

import { capture, lab } from './lab';
import { inspect, intersect } from './regions';
import type { TrackPosition } from '../../src/shared/circuit/track';

declare global {
  interface Window {
    driveLoc?: TrackPosition;
  }
}
const site = await lab([
  {
    name: 'read-clock',
    enforce: 'pre',
    transform(src, id) {
      if (id.endsWith('/src/circuit-drive.tsx'))
        return src.replace('let clock = fresh();', 'let clock=fresh();window.driveLoc=clock.loc;');
    },
  },
]);
const quick = process.argv.includes('--quick');
const results = [];
let shots = 0,
  lifted = 0,
  minimum = Infinity,
  brakes = 0,
  peak = 0;
try {
  for (const gl of quick ? [false] : [false, true])
    for (const mode of ['gp', 'down', 'up']) {
      const en = (mode === 'up') !== gl;
      const page = await site.open(gl, en, 800, { waitForFinish: true });
      await page.keyboard.press(mode === 'gp' ? 'c' : 'h');
      if (mode === 'gp') await page.locator('.ct-battle').click();
      else {
        if (mode === 'up') await page.locator('.mp-tabs button').nth(1).click();
        await page.locator('.mp-rule').selectOption('classic');
      }
      await page.locator('.guide-mode').selectOption('detail');
      await page.locator(mode === 'gp' ? '.ct-go' : '.mp-go').click();
      await page.locator('.ct-duel-clock').waitFor();
      await page.evaluate(() => {
        const game = window.driveBattle,
          me = game.field.cars[0]!;
        while (!game.judge.started && game.ticks < 2000) window.driveStep(me.driver.roll(me, 12));
        if (!game.judge.started) throw Error('No start');
      });
      const sites = mode === 'gp' ? [182, 264] : mode === 'down' ? [2225, 2260] : [914, 1750];
      for (const [i, index] of sites.entries())
        for (const width of quick ? [800] : [800, 1440, 1920]) {
          await page.setViewportSize({
            width,
            height: width === 800 ? 500 : width === 1440 ? 900 : 1080,
          });
          for (const night of [false, true])
            for (const hood of mode === 'down' && !quick ? [false, true] : [!!i !== gl]) {
              const stem = [
                gl ? 'gl' : 'gpu',
                mode,
                index,
                width,
                night ? 'night' : 'day',
                hood ? 'hood' : 'chase',
              ].join('-');
              await page.evaluate(
                ({ index, hood, night, i }) => {
                  const field = window.driveBattle.field,
                    h = window.driveHooks,
                    r = h.renderer;
                  r.circuitTime = night ? 'late_night' : 'midday';
                  r['lightStage'] = undefined;
                  r.hoodView = hood;
                  for (let slot = 0; slot < 2; slot++) {
                    const start = index + slot * 5,
                      car = field.cars[slot]!;
                    field['physics'].stage(slot, start, 0, i ? 6 : 32);
                    car.loc.update(car.state.position, start);
                    if (!slot) window.driveLoc?.update(car.state.position, start);
                  }
                  // Check the low end of mouse look near the GP crest.
                  Object.assign(h.sim.getSnapshot(), {
                    freelookPitch: hood && index === 264 ? -0.19 : 0,
                  });
                  r.resetVisuals(h.sim.getSnapshot());
                  h.draw(false);
                },
                { index, hood, night, i },
              );
              await page.waitForTimeout(300);
              const state = await page.evaluate(() => {
                const h = window.driveHooks,
                  r = h.renderer,
                  g = r.guide!;
                h.draw(false);
                const call = document.querySelector<HTMLElement>('.corner-call');
                if (!call)
                  throw Error(
                    'No call ' + [g.direction, g.distance, g.visible, document.body.innerText],
                  );
                const box = call.getBoundingClientRect();
                const q = r['guideProbe'].clone();
                let clear = innerHeight,
                  samples = 0;
                const road = r['road']!;
                for (let j = 4; j <= 46; j++) {
                  const p = road.track.points[road.index + j]!;
                  q.set(p.x, p.y, p.z).project(r['cameraRig'].camera);
                  const x = ((1 + q.x) * innerWidth) / 2;
                  if (q.z > 1 || q.z < -1 || x < box.left || x > box.right) continue;
                  samples++;
                  clear = Math.min(
                    clear,
                    ((1 - q.y) * innerHeight * r['roadFraction']) / 2 - box.bottom,
                  );
                }
                return {
                  samples,
                  clear,
                  marks: r['marks']!['mesh'].visible,
                  text: call.innerText,
                  brake: g.brake,
                  dir: g.direction,
                  severity: g.severity,
                  top: parseFloat(call.style.top),
                  target: g.targetKmh,
                  arrows: call.querySelectorAll('svg').length,
                  clipped: Array.from(call.querySelectorAll('svg,div')).some((e) => {
                    const b = e.getBoundingClientRect();
                    return (
                      b.left < box.left - 1 ||
                      b.right > box.right + 1 ||
                      b.top < box.top - 1 ||
                      b.bottom > box.bottom + 1
                    );
                  }),
                };
              });
              const data = await capture(page, '53b', stem, [
                '.corner-call',
                '.ct-clock',
                '.ct-banner>div',
                '.ct-buttons',
                '.ct-mini',
              ]);
              const { pixels } = inspect('artifacts/drive/53b', stem);
              const call = data.boxes[0]!;
              const total = pixels();
              const details = stem + ' ' + JSON.stringify({ state, total, boxes: data.boxes });
              assert(total.ai > 50, details);
              assert.deepEqual(pixels(call), { player: 0, ai: 0 }, details);
              for (const box of data.boxes.slice(1))
                if (box) assert(!intersect(call, box), details);
              assert(
                state.clear > 0 && state.arrows === 2 && !state.clipped && state.marks,
                details,
              );
              assert(
                state.text.includes(String(state.target)) &&
                  state.text.includes(en ? (i ? 'Target' : 'Brake') : i ? '권장' : '감속'),
                details,
              );
              assert.equal(state.brake, !i, details);
              assert(!en || state.text.includes(state.dir > 0 ? 'right' : 'left'), details);
              assert(state.top >= 8 && state.top <= 22, details);
              minimum = Math.min(minimum, state.clear);
              lifted += Number(state.top < 22);
              brakes += Number(state.brake);
              peak = Math.max(peak, data.calls);
              results.push({ stem, ...data, state, total, overlap: pixels(call) });
              shots++;
              if (quick) console.log(stem, state.text.replaceAll('\n', ' '), state.clear, total.ai);
            }
        }
      for (const phase of ['off', 'on', 'finish']) {
        if (phase === 'finish')
          await page.evaluate(() => {
            window.driveBattle.progress[0]!.finish = window.driveBattle.ticks;
          });
        else await page.keyboard.press('n');
        await page.waitForFunction(
          (on) => {
            const r = window.driveHooks.renderer;
            return (
              r['marks']!['mesh'].visible === on && !!document.querySelector('.corner-call') === on
            );
          },
          phase === 'on',
          { timeout: 3000 },
        );
      }
      await page.close();
    }
  assert(lifted > 0);
  if (!quick) writeFileSync('artifacts/drive/53b/guide.json.gz', gzipSync(JSON.stringify(results)));
  console.log({ shots, minimum, lifted, brakes, peak });
} finally {
  await site.close();
}
