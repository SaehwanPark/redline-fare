import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { uncachedNavigations } from '../art/served';
import { installDrawCounter } from '../browser/draw-calls';
import { installClock } from '../browser/keyboard';
import { observeContest } from '../duel/watch';
import { build, folder, verifiedSite, viewport } from '../mountain/site';
import { choosePass } from './candidate-round';

// A screenshot can show a newer cockpit value between two DOM refreshes.
// Start on a shared refresh and check each reading against its own source tick.
function sample(hz: number) {
  const { sim, renderer } = window.zipSession!;
  const cabin = renderer.view.cabin!;
  const { dials } = cabin;
  const rows: number[][] = [];
  // Use the epoch from installClock to keep the 50 ms threshold exact.
  let prior = -Infinity,
    source = -1,
    now = 100000;
  for (let frame = 0; frame <= hz * 6; frame++) {
    const period = frame === 0 ? 50 : 1000 / hz;
    now += period;
    window.replayKeys([frame > hz * 5.8 ? 'WA' : 'W'], period);
    const v = sim.getSnapshot();
    const speed = Math.round(Math.abs(v.speedKmh)),
      rpm = Math.round(v.engineRpm),
      gear = v.gear < 0 ? 10 : v.gear === 0 ? 11 : v.gear;
    if (
      !cabin.group.visible ||
      !Number.isFinite(v.steeringAngleRad) ||
      dials.speed !== speed ||
      dials.rpm !== rpm ||
      dials.gear !== gear ||
      Math.abs(cabin.wheel.rotation.z - v.steeringAngleRad * cabin.layout.ratio) > 1e-8
    )
      throw Error('Cabin mismatch at tick ' + v.tick);
    if (now - prior >= 50) {
      prior = now;
      source = frame;
    }
    rows.push([
      v.tick,
      source,
      speed,
      rpm,
      gear,
      Number(document.querySelector('.drive-meter .meter-digits')!.textContent!),
      parseInt(document.querySelector('.drive-meter .meter-rpm')!.textContent!, 10),
      '0123456789RND'.indexOf(document.querySelector('.drive-meter .hud-gear')!.textContent!),
      v.steeringAngleRad,
    ]);
  }
  const clean = window.duelBattle.clean;
  return { rows, fault: clean?.fault, failed: clean?.failedAt };
}
const { serve, manifest } = verifiedSite();
const server = await serve();
const browser = await chromium.launch({ channel: 'chrome' });
const results = [];
try {
  for (const gl of [false, true])
    for (const hz of [20, 60]) {
      const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const proof = await uncachedNavigations(page, server.url);
      assert(proof);
      const detach = await observeContest(page, server.url, build, true);
      await page.addInitScript(installClock, 1000 / hz);
      await page.addInitScript(installDrawCounter, gl);
      await page.goto(server.url + '?seed=71');
      await page.locator('.title-pass').click();
      await choosePass(page, false);
      await page.locator('select:has(option[value=late_night])').selectOption('late_night');
      await page.locator('.mp-go').click();
      await page.locator('.ct-duel-clock').waitFor();
      await page.keyboard.press('v');
      await page.keyboard.press('v');
      await page.waitForFunction(
        () => {
          window.replayKeys([''], 0);
          return window.zipSession?.renderer.view.cabin?.group.visible;
        },
        undefined,
        { polling: 30 },
      );
      await detach();
      const { rows, fault, failed } = await page.evaluate(sample, hz);
      assert(await page.evaluate((gl) => window.drawCount[gl ? 'webgl2' : 'webgpu'] > 0, gl));
      const receipt = await proof();
      assert.equal(receipt.zip, manifest.zip);
      assert.deepEqual(errors, []);
      const updates = rows.filter((r, i) => r[1] === i).length;
      const held = rows.filter((r) => r[3] !== r[6]).length;
      for (const [i, row] of rows.entries()) {
        const reference = rows[row[1]!]!;
        assert.deepEqual(
          row.slice(5, 8),
          reference.slice(2, 5),
          'HUD at frame ' + i + ' tick ' + row[0],
        );
        assert(i - row[1]! <= 3);
      }
      assert(rows.some((r) => Math.abs(r[8]!) > 0.01));
      assert(hz === 20 ? held === 0 : held > 0);
      console.log(gl ? 'gl' : 'gpu', hz, rows.length, updates, held, fault, failed);
      results.push({ gl, hz, rows, updates, held, fault, failed, receipt, errors });
      await page.close();
    }
  writeFileSync(join(folder, 'meters.json.gz'), gzipSync(JSON.stringify(results)));
} finally {
  await browser.close();
  await server.close();
}
