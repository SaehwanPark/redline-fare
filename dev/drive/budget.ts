import { chooseGrid, chooseDuel, checkField } from './mixed-fields';
import { mirrorProbe } from './mirror-probe';
import { passProbe } from './pass-probe';
import { courseProbe } from './map-circuit-probe';
import { clickDrive } from '../browser/start-shift';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { useLicense } from '../browser/licensed';
import { lab } from './lab';

const args = process.argv.slice(2);
const drive = args.includes('--drive');
const mirror = args.includes('--mirror');
const rear = args.includes('--rear');
const cockpit = mirror || rear || args.includes('--cockpit');
const only = args
  .find((arg) => arg.startsWith('--routes='))
  ?.slice(9)
  .split(',');
const seconds = args.includes('--quick') ? 5 : 60;
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/drive/budget';
mkdirSync(dir, { recursive: true });
const site = await lab([
  ...(mirror ? [mirrorProbe] : []),
  ...(only?.includes('sports') || only?.includes('finish') ? [courseProbe] : []),
  ...(only?.includes('legends') ? [passProbe] : []),
]);
try {
  for (const gl of [false, true])
    for (const route of only ??
      (args.includes('--all')
        ? ['race', 'mountain', 'city', 'practice']
        : args.includes('--race')
          ? ['race']
          : args.includes('--local')
            ? ['city', 'practice']
            : ['mountain', 'gp'])) {
      if (
        (args.includes('--gl') && !gl) ||
        (args.includes('--gpu') && gl) ||
        (args.includes('--gp') && route !== 'gp') ||
        (args.includes('--mountain') && route !== 'mountain')
      )
        continue;
      const mixed = route.startsWith('mix-');
      const duel = route.startsWith('duel-');
      const mountain =
        route === 'mountain' || route === 'legends' || route === 'duel-up' || route === 'duel-down';
      const page = await site.open(gl, gl, 1440, { waitForFinish: true, muted: false });
      const title = route === 'title';
      if (title) {
        await page.goto(page.url() + '?seed=71');
        await page.waitForFunction(
          () => !!window.driveHooks && !!document.querySelector('.title-city'),
        );
      } else if (route === 'city') {
        await useLicense(page);
        await page.goto(page.url() + '?seed=71');
        await clickDrive(page);
        await page.waitForFunction(() => !!window.driveCity);
        await page.evaluate(() => window.driveCity!.time('late_night'));
      } else if (route === 'practice') {
        await page.goto(page.url() + '?center=practice&subject=free&skip=1');
        await page.locator('.dc-speed').waitFor();
        await page.evaluate(() => {
          window.driveHooks.renderer.circuitTime = 'late_night';
          window.driveHooks.step = window.driveStep;
        });
      } else {
        await page.keyboard.press(mountain ? 'h' : 'c');
        if (duel) await chooseDuel(page, route);
        else if (route === 'legends') await page.locator('.mp-car').selectOption('evo');
        else if (mountain) {
          await page.locator('.mp-rule').selectOption('classic');
          if (rear) await page.locator('.mp-role').selectOption('0');
        } else if (route === 'sports') {
          await page.locator('select:has(option[value=gc8])').first().selectOption('r32');
          await page.locator('.ct-setup > .ct-choice button').nth(1).click();
          await page.locator('.ct-live-option').check();
        } else if (mixed) await chooseGrid(page, route);
        else if (route === 'race') {
          await page.locator('.ct-race').click();
          await page.locator('.ct-count').selectOption('8');
          if (rear) await page.locator('select:has(option[value=front])').selectOption('front');
        } else if (route !== 'finish') {
          await page.locator('.ct-battle').click();
          await page.locator('.ct-battle-route select').first().selectOption('3');
        }
        if (args.includes('--no-map')) await page.locator('.map-switch input').uncheck();
        if (args.includes('--detail')) await page.locator('.guide-mode').selectOption('detail');
        await page.locator('select:has(option[value=late_night])').selectOption('late_night');
        await page.locator(mountain ? '.mp-go' : '.ct-go').click();
        if (route === 'legends') {
          await page.locator('.mp-route').waitFor();
          await page.evaluate(() => {
            const { sim } = window.driveHooks,
              { clock } = window.passRun;
            if (sim.getPreset().track?.model !== 'evo') throw Error('Legends preset');
            const cars = [{ spec: sim.getPreset(), state: sim.getSnapshot(), loc: clock.loc }];
            window.driveHooks.step = () => window.driveStep(window.passPilot.drive(cars, 0));
          });
        } else if (route === 'sports' || route === 'finish') {
          await page.locator('.ct-live').waitFor();
          await page.evaluate(
            ({ route, seconds }) => {
              const { sim } = window.driveHooks,
                { clock, pilot } = window.courseProbe;
              if (route === 'sports' && sim.getPreset().mountain?.id !== 'r32')
                throw Error('sports preset');
              const cars = [{ spec: sim.getPreset(), state: sim.getSnapshot(), loc: clock.loc }];
              if (route === 'finish') {
                const target = seconds === 60 ? 24000 : 26900;
                while (sim.getSnapshot().tick < target) window.driveStep(pilot.drive(cars, 0));
                window.driveHooks.renderer.resetVisuals(sim.getSnapshot());
              }
              window.driveHooks.step = () => window.driveStep(pilot.drive(cars, 0));
            },
            { route, seconds },
          );
        } else if (mixed || duel) await checkField(page, route);
        else await page.locator(route === 'race' ? '.ct-race-clock' : '.ct-duel-clock').waitFor();
      }
      if (
        mixed ||
        duel ||
        ['race', 'mountain', 'gp', 'sports', 'legends', 'finish'].includes(route)
      )
        assert.equal(await page.locator('.route-map').count(), Number(!args.includes('--no-map')));
      if (cockpit && !title) {
        await page.evaluate(() => window.driveHooks.renderer.view.select('cockpit'));
      }
      if (rear) {
        await page.keyboard.down('z');
        await page.locator('.rear-notice').waitFor();
      }
      if (args.includes('--no-meter')) {
        await page.keyboard.press('i');
        await page.locator('.meter-digits').waitFor({ state: 'hidden' });
      }
      await page.keyboard.press('Shift');
      const { samples, backend, elapsed, ticks } = await page.evaluate(
        async ({ seconds, drive, title }) => {
          const game = !document.querySelector('.ct-race-clock,.ct-duel-clock')
            ? null
            : document.querySelector('.ct-race-clock')
              ? window.driveRace
              : window.driveBattle;
          const { renderer, sim } = window.driveHooks;
          const clock = game ?? {
            get ticks() {
              return sim.getSnapshot().tick;
            },
            over: false,
          };
          if (game) {
            const { field, progress } = game;
            const me = field.cars[0]!;
            if ('judge' in game) {
              while (!game.judge.started && game.ticks < 2000)
                window.driveStep(me.driver.roll(me, 12));
              if (!game.judge.started) throw Error('No start');
            } else {
              while (game.countdown || game.ticks < 60)
                window.driveStep(me.driver.drive(field.cars, 0));
            }
            if (drive) {
              window.driveHooks.step = () => window.driveStep(me.driver.drive(field.cars, 0));
            } else {
              // Isolate the spectator camera with the full field near the grid.
              progress[0]!.finish = game.ticks;
              if ('board' in game) game.board.update();
              window.driveHooks.step = window.driveStep;
            }
          }
          const warm = clock.ticks + 360;
          const readyAt = performance.now() + 3000;
          const c = window.drawCount;
          const raw = new Float64Array((seconds + 5) * 500 * 3);
          let n = 0,
            start = 0,
            last = 0,
            begin = 0;

          const deadline = performance.now() + 15000;
          await new Promise<void>((resolve, reject) => {
            const meter = {
              mark(t: number) {
                if (!start && t > deadline) {
                  reject(Error('Incomplete warmup at ' + clock.ticks));
                  return;
                }
                if (
                  !start &&
                  (!game || drive || renderer.spectator) &&
                  (title ? t >= readyAt : clock.ticks >= warm)
                ) {
                  start = last = t;
                  begin = clock.ticks;
                } else if (start) {
                  if (
                    (game && (drive ? game.results : !renderer.spectator)) ||
                    clock.over ||
                    n >= raw.length ||
                    t - start > (seconds + 10) * 1000
                  ) {
                    reject(Error('Incomplete at ' + clock.ticks));
                    return;
                  }
                  raw[n++] = t - last;
                  raw[n++] = clock.ticks;
                  raw[n++] = Math.max(c.webgpu + c.webgl2, renderer.stats.drawCalls);
                  last = t;
                  if (
                    t - start >= seconds * 1000 &&
                    (title || clock.ticks - begin >= seconds * 120)
                  ) {
                    resolve();
                    return;
                  }
                }
                c.webgpu = c.webgl2 = 0;
                requestAnimationFrame(meter.mark);
              },
            };
            requestAnimationFrame(meter.mark);
          });
          return {
            samples: Array.from(raw.subarray(0, n)),
            backend: renderer.stats.backendName,
            elapsed: last - start,
            ticks: clock.ticks - begin,
          };
        },
        { seconds, drive, title },
      );
      if (title) {
        assert.equal(ticks, 0);
        assert.equal(await page.locator('.title-city').count(), 1);
      }
      if (cockpit && !title)
        assert(
          await page.evaluate((rear) => {
            const view = window.driveHooks.renderer.view;
            return view.rear === rear && view.cabin?.group.visible === !rear;
          }, rear),
        );
      const crossing =
        route === 'finish'
          ? await page.evaluate(() => {
              const challenge = window.driveHooks.challenge;
              if (challenge?.receipt !== 'first' || challenge.run?.clean !== 1)
                throw Error('Missing clean lap');
              return challenge.run.lastFinish;
            })
          : undefined;
      await page.close();
      const intervals = samples.filter((_, i) => i % 3 === 0).sort((a, b) => a - b);
      const at = (p: number) => +intervals[Math.ceil(intervals.length * p) - 1]!.toFixed(3);
      const peak = Math.max(...samples.filter((_, i) => i % 3 === 2));
      const summary = {
        route,
        cockpit,
        mirror,
        rear,
        meter: !args.includes('--no-meter'),
        map: !args.includes('--no-map'),
        drive,
        backend,
        elapsed,
        ticks,
        frames: intervals.length,
        p95: at(0.95),
        p99: at(0.99),
        peak,
        crossing,
      };
      console.log(summary);
      writeFileSync(
        dir + '/' + route + '-' + (gl ? 'gl' : 'gpu') + '-' + seconds + '.json.gz',
        gzipSync(JSON.stringify({ summary, samples })),
      );
      assert(backend.endsWith(gl ? 'WebGL2' : 'WebGPU'));
      if (mirror) assert(peak > 0 && cockpit);
      else assert(summary.p95 <= 17 && summary.p99 <= 33.4 && peak > 0 && peak <= 100);
    }
} finally {
  await site.close();
}
