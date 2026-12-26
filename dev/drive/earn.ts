import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { lab } from './lab';
import { trophyProbe } from './trophy-probe';
import { courseProbe } from './map-circuit-probe';
import { passProbe } from './pass-probe';
import { trophyRoutes } from '../../src/shared/trophies';
import { formatTime } from '../../src/shared/circuit/timing';
import { fleet } from '../../src/shared/fleet';

const viaCase = process.argv.includes('--case');
const dir =
  process.env.REDLINE_VIEWS_DIR ?? (viaCase ? 'artifacts/drive/59a' : 'artifacts/drive/58b');
const quick = process.argv.includes('--quick');
const gl = process.argv.includes('--gl');
const reference: { id: string; car: string; ticks: number; times: number[] }[] = JSON.parse(
  gunzipSync(readFileSync('docs/data/drive/58a/solo.json.gz')).toString(),
);
const site = await lab([trophyProbe, courseProbe, passProbe]);
mkdirSync(dir, { recursive: true });
try {
  const page = await site.open(gl, gl);
  const rows = [];
  assert.deepEqual(await page.evaluate(() => window.awards.read().items), []);
  for (const [index, route] of trophyRoutes.entries()) {
    const pass = index >= 3;
    for (const car of quick ? (['ff_compact', 'evo', 'gc8'] as const) : fleet) {
      const expected = reference.find((r) => r.id === route && r.car === car)!;
      const target = '[data-pick="' + car + ':' + route + '"]';
      await page.keyboard.press(viaCase ? 'b' : pass ? 'h' : 'c');
      if (viaCase) {
        await page.locator(target + '[data-owned=false]').click();
        await page.locator('.tc-go').click();
      } else if (pass) {
        if (route === 'up') await page.locator('.mp-tabs button').nth(1).click();
        await page.locator('.mp-rule').selectOption('solo');
        await page.locator('.mp-car').selectOption(car);
      } else {
        await page.locator('.ct-routes button').nth(index).click();
        await page.locator('.ct-roster button').first().click();
        await page
          .locator('.ct-selects:not(.ct-section) label:first-child select')
          .first()
          .selectOption(car);
      }
      await page.locator(pass ? '.mp-go' : '.ct-go').click();
      await page.locator(pass ? '.mp-route' : '.ct-clock').waitFor();
      if (process.argv.includes('--cockpit')) {
        await page.evaluate(() => window.driveHooks.renderer.view.select('cockpit'));
        await page.waitForFunction(() => !!window.driveHooks.renderer.view.cabin?.group.visible);
      }
      const result = await page.evaluate(
        ({ pass, limit }) => {
          const h = window.driveHooks,
            run = h.challenge?.run;
          if (!run) throw Error('No challenge');
          const { clock } = pass ? window.passRun : window.courseProbe;
          const pilot = pass ? window.passPilot : window.courseProbe.pilot;
          const v = h.sim.getSnapshot();
          const field = [{ spec: h.sim.getPreset(), loc: clock.loc, state: v }];
          while (!run.completed && v.tick < limit + 1500) window.driveStep(pilot.drive(field, 0));
          return {
            ...h.challenge!.place,
            clean: run.clean,
            ticks: v.tick,
            time: run.lastSeconds,
            fault: run.lastFault,
            failedAt: run.lastFailedAt,
          };
        },
        { pass, limit: expected.ticks },
      );
      console.log(route, car, result.ticks, result.time, result.fault ?? 'ok', result.failedAt);
      assert.equal(result.route, route);
      assert.equal(result.car, car);
      assert.equal(result.clean, 1);
      if (!pass) assert.deepEqual([result.ticks, result.time], [expected.ticks, expected.times[0]]);
      await page.waitForFunction(() => window.driveHooks.challenge?.receipt === 'first');
      const current = await page.evaluate(
        async ({ car, route }) => {
          const tab = window.awards;
          const item = tab.read().items.find((it) => it.car === car && it.route === route);
          if (!item) throw Error('Missing result');
          const second = await tab.save(item);
          return {
            total: tab.read().items.length,
            count: item.count,
            seconds: item.firstSeconds,
            best: item.bestSeconds,
            second,
          };
        },
        { route, car },
      );
      assert.deepEqual(current, {
        total: rows.length + 1,
        count: 1,
        seconds: result.time,
        best: result.time,
        second: 'duplicate',
      });
      rows.push({ ...result, ...current });
      if (viaCase) {
        if (pass) await page.locator('.mp-stop .mp-tabs button:last-child').click();
        else {
          await page.keyboard.press('Escape');
          await page.locator('.ct-stop button:last-child').click();
        }
        await page.locator(pass ? '.mp-menu .mp-car' : '.ct-menu').waitFor();
        await page.keyboard.press('Escape');
        await page.locator(target + '[data-owned=true]:focus').waitFor();
        assert((await page.locator('.tc-detail').innerText()).includes(formatTime(result.time)));
        await page.keyboard.press('Escape');
        await page.locator('.title-trophies:focus').waitFor();
        assert.equal(
          await page.locator('.title-trophies strong').textContent(),
          rows.length + '/90',
        );
      }
      await page.reload();
      await page.locator('.title-pass').waitFor();
      assert.equal(await page.evaluate(() => window.awards.read().items.length), rows.length);
    }
  }
  const saved = await page.evaluate(() => window.awards.read());
  assert(saved.items.every((item) => item.count === 1));
  assert.equal(saved.items.length, quick ? 15 : 90);
  assert(!saved.unavailable && !saved.damaged);
  const file = dir + '/earn-' + (gl ? 'gl' : 'gpu') + (quick ? '-quick' : '') + '.json.gz';
  writeFileSync(file, gzipSync(JSON.stringify({ rows, saved })));
  console.log(file, saved.items.length);
  await page.close();
} finally {
  await site.close();
}
