import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { lab } from './lab';
import { trophyProbe } from './trophy-probe';
import { passProbe } from './pass-probe';
import { checkField, chooseDuel, chooseGrid } from './mixed-fields';

declare global {
  interface Window {
    eventAxes: Float64Array;
  }
}
const dir = 'artifacts/drive/58b';
mkdirSync(dir, { recursive: true });
const site = await lab([trophyProbe, passProbe]);
const rows = [];
try {
  for (const gl of [false, true]) {
    for (const route of ['duel-gp', 'duel-down', 'mix-gp-8', 'trip']) {
      const race = route.startsWith('mix-'),
        trip = route === 'trip';
      const pass = route === 'duel-down' || trip;
      const page = await site.open(gl, gl, 800, { waitForFinish: gl });
      await page.keyboard.press(pass ? 'h' : 'c');
      if (trip) {
        await page.locator('.mp-rule').selectOption('trip');
        await page.locator('.mp-car').selectOption('evo');
      } else if (race) await chooseGrid(page, route);
      else await chooseDuel(page, route);
      await page.locator(pass ? '.mp-go' : '.ct-go').click();
      const times = [];
      if (trip) {
        await page.locator('.mp-route').waitFor();
        for (const stage of ['down', 'up']) {
          if (stage === 'up') {
            await page.locator('.mp-next').click();
            await page.waitForFunction(
              () =>
                window.passRun.trip?.stage === 'up' &&
                window.driveHooks.challenge?.place.route === 'up' &&
                window.driveHooks.sim.getSnapshot().tick === 0,
            );
          }
          const result = await page.evaluate(() => {
            const h = window.driveHooks,
              v = h.sim.getSnapshot(),
              { clock } = window.passRun;
            const field = [{ spec: h.sim.getPreset(), loc: clock.loc, state: v }];
            while (!window.passRun.done && v.tick < 100000)
              window.driveStep(window.passPilot.drive(field, 0));
            h.draw(false);
            return {
              time: clock.last,
              clean: clock.clean?.clean,
              stage: window.passRun.trip?.stage,
            };
          });
          assert.equal(result.clean, 1);
          assert.equal(result.stage, stage === 'up' ? 'complete' : 'turn');
          times.push(result.time);
          await page.waitForFunction(() => window.driveHooks.challenge?.receipt === 'first');
        }
      } else {
        await checkField(page, route);
        const prefix =
          'artifacts/drive/57c/' + (race ? 'grids/gp-8' : 'mixed/' + route.slice(5) + '-evo-r32-1');
        const expected = JSON.parse(gunzipSync(readFileSync(prefix + '.json.gz')).toString());
        const raw = gunzipSync(readFileSync(prefix + '.f64.gz'));
        assert.equal(createHash('sha256').update(raw).digest('hex'), expected.input);
        await page.evaluate((base64) => {
          const binary = atob(base64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
          window.eventAxes = new Float64Array(bytes.buffer);
        }, raw.toString('base64'));
        for (let lap = 1; lap <= (race ? 5 : 1); lap++) {
          const result = await page.evaluate(
            ({ race, lap }) => {
              const h = window.driveHooks;
              const game = race ? window.driveRace : window.driveBattle;
              const monitor = game.clean!;
              const u = game.field.cars[0]!.driver.input;
              u.throttle = u.steer = 1;
              if ('countdown' in game) while (game.countdown) window.driveStep(u);
              const axes = window.eventAxes;
              while (!game.results && monitor.completed < lap && game.ticks * 3 < axes.length) {
                const i = game.ticks * 3;
                u.throttle = i === 0 && !race ? 1 : axes[i]!;
                u.brake = axes[i + 1]!;
                u.steer = axes[i + 2]!;
                window.driveStep(u);
              }
              h.draw(false);
              return {
                clean: monitor.clean,
                failed: monitor.lastFault,
                at: monitor.lastFailedAt,
                finish: monitor.lastFinish,
                time: monitor.lastSeconds,
                rank: 'board' in game ? game.board.rank[0] : game.judge.winner,
              };
            },
            { race, lap },
          );
          console.log(route, gl, lap, result);
          assert.equal(result.clean, lap);
          assert.equal(
            result.finish,
            Math.ceil(race ? expected.lines[0][lap] : expected.finish[0]),
          );
          if (!race || lap === 5)
            assert.equal(result.rank, race ? expected.rank[0] : expected.winner);
          times.push(result.time);
          await page.waitForFunction((n) => window.awards.read().items[0]?.count === n, lap);
        }
      }
      await page.reload();
      await page.locator('.title-pass').waitFor();
      const items = await page.evaluate(() => window.awards.read().items);
      assert.deepEqual(
        items.map((t) => t.route),
        trip ? ['down', 'up'] : [pass ? 'down' : 'gp'],
      );
      assert(items.every((t) => t.car === (race ? 'r32' : 'evo')));
      assert.deepEqual(
        items.flatMap((t) => t.finishes.map((f) => f[2])),
        times,
      );
      rows.push({ gl, route, times, items });
      await page.close();
    }
  }
  for (let i = 0; i < 4; i++) assert.deepEqual(rows[i]!.times, rows[i + 4]!.times);
  writeFileSync(dir + '/events.json.gz', gzipSync(JSON.stringify(rows)));
} finally {
  await site.close();
}
