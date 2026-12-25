import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { lab } from './lab';

const args = process.argv.slice(2);
const seconds = args.includes('--quick') ? 5 : 60;
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/drive/budget';
mkdirSync(dir, { recursive: true });
const site = await lab();
try {
  for (const gl of [false, true])
    for (const route of args.includes('--race') ? ['race'] : ['mountain', 'gp']) {
      if (
        (args.includes('--gl') && !gl) ||
        (args.includes('--gpu') && gl) ||
        (args.includes('--gp') && route !== 'gp') ||
        (args.includes('--mountain') && route !== 'mountain')
      )
        continue;
      const mountain = route === 'mountain';
      const page = await site.open(gl, gl, 1440, { waitForFinish: true, muted: false });
      await page.keyboard.press(mountain ? 'h' : 'c');
      if (mountain) await page.locator('.mp-rule').selectOption('classic');
      else if (route === 'race') {
        await page.locator('.ct-race').click();
        await page.locator('.ct-count').selectOption('8');
      } else {
        await page.locator('.ct-battle').click();
        await page.locator('.ct-battle-route select').first().selectOption('3');
      }
      await page.locator('select:has(option[value=late_night])').selectOption('late_night');
      await page.locator(mountain ? '.mp-go' : '.ct-go').click();
      await page.locator(route === 'race' ? '.ct-race-clock' : '.ct-duel-clock').waitFor();
      await page.keyboard.press('Shift');
      const { samples, backend, elapsed, ticks } = await page.evaluate(async (seconds) => {
        const game = document.querySelector('.ct-race-clock')
          ? window.driveRace
          : window.driveBattle;
        const { field, progress } = game;
        const { renderer } = window.driveHooks;
        const me = field.cars[0]!;
        // Deliberately isolate the spectator camera. Start it with both cars
        // live near the grid for the worst-case close-up and run the real AI.
        if ('judge' in game) {
          while (!game.judge.started && game.ticks < 2000) window.driveStep(me.driver.roll(me, 12));
          if (!game.judge.started) throw Error('No start');
        } else {
          while (game.countdown || game.ticks < 60)
            window.driveStep(me.driver.drive(field.cars, 0));
        }
        progress[0]!.finish = game.ticks;
        if ('board' in game) game.board.update();
        window.driveHooks.step = window.driveStep;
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
                reject(Error('No spectator camera at ' + game.ticks));
                return;
              }
              if (!start && renderer.spectator && game.ticks >= progress[0]!.finish + 360) {
                start = last = t;
                begin = game.ticks;
              } else if (start) {
                if (
                  !renderer.spectator ||
                  game.over ||
                  n >= raw.length ||
                  t - start > (seconds + 10) * 1000
                ) {
                  reject(Error('Incomplete at ' + game.ticks));
                  return;
                }
                raw[n++] = t - last;
                raw[n++] = game.ticks;
                raw[n++] = Math.max(c.webgpu + c.webgl2, renderer.stats.drawCalls);
                last = t;
                if (t - start >= seconds * 1000 && game.ticks - begin >= seconds * 120) {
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
          ticks: game.ticks - begin,
        };
      }, seconds);
      await page.close();
      const intervals = samples.filter((_, i) => i % 3 === 0).sort((a, b) => a - b);
      const at = (p: number) => +intervals[Math.ceil(intervals.length * p) - 1]!.toFixed(3);
      const peak = Math.max(...samples.filter((_, i) => i % 3 === 2));
      const summary = {
        route,
        backend,
        elapsed,
        ticks,
        frames: intervals.length,
        p95: at(0.95),
        p99: at(0.99),
        peak,
      };
      console.log(summary);
      writeFileSync(
        dir + '/' + route + '-' + (gl ? 'gl' : 'gpu') + '-' + seconds + '.json.gz',
        gzipSync(JSON.stringify({ summary, samples })),
      );
      assert(backend.endsWith(gl ? 'WebGL2' : 'WebGPU'));
      assert(summary.p95 <= 17 && summary.p99 <= 33.4 && peak > 0 && peak <= 100);
    }
} finally {
  await site.close();
}
