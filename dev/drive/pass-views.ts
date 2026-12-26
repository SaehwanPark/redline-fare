import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import type { Page } from 'playwright';
import { passProbe } from './pass-probe';
import { inspect, intersect } from './regions';
import { lab, capture } from './lab';
import { legends, type Legend } from '../../src/shared/fleet';
import { legendPreset } from '../../src/shared/circuit/legends';

const site = await lab([passProbe]),
  dir = 'artifacts/drive/57b',
  quick = process.argv.includes('--quick');
mkdirSync(dir, { recursive: true });
const rows = [];
const runs: {
  car: string;
  uphill: boolean;
  ticks: number;
  time: number;
  end?: number;
  key: string;
}[] = JSON.parse(gunzipSync(readFileSync(dir + '/pass.json.gz')).toString());
async function drive(page: Page, target = 10000) {
  return page.evaluate((distance) => {
    const { sim, draw, renderer } = window.driveHooks,
      pilot = window.passPilot;
    const { clock, trip, replay } = window.passRun,
      v = sim.getSnapshot();
    const cars = [{ spec: sim.getPreset(), loc: clock.loc, state: v }];
    const rev = sim.getPoseRevision();
    while (!window.passRun.done && clock.loc.s < distance && v.tick < 100000) {
      window.driveStep(pilot.drive(cars, 0));
      if (clock.fault || clock.lastFault || sim.getPoseRevision() !== rev)
        throw Error([clock.fault, clock.lastFault, v.tick].join(':'));
    }
    renderer.resetVisuals(v);
    draw(false);
    return {
      car: sim.getPreset().track?.model,
      at: v.tick,
      ticks: clock.lastTick,
      time: clock.last,
      energy: v.track?.electric?.energyKWh,
      wheels: v.groundedWheels,
      speed: v.speedMs,
      stage: trip?.stage,
      total: trip?.total,
      best: trip?.best,
      valid: clock.valid,
      ghost: replay?.lap?.time,
      prior: clock.best?.time,
    };
  }, target);
}
async function open(page: Page, car: Legend, up: boolean, trip: boolean, night: boolean) {
  await page.locator('.title-pass').waitFor();
  await page.keyboard.press('h');
  if (up) await page.locator('.mp-tabs button').nth(1).click();
  await page.locator('.mp-car').selectOption(car);
  if (trip) await page.locator('.mp-rule').selectOption('trip');
  if (night) await page.locator('select:has(option[value=late_night])').selectOption('late_night');
  await page.locator('.guide-mode').selectOption('detail');
  await page.locator('.mp-go').click();
  await page.locator('.mp-route').waitFor();
  const start = await drive(page, -200);
  assert.equal(start.at, 0);
  assert.equal(start.car, car);
  assert.equal(start.energy, legendPreset(car).track!.electric?.initialKWh);
  return start;
}
async function shot(page: Page, name: string, hood: boolean) {
  await page.evaluate((hood) => {
    const { sim, renderer, draw } = window.driveHooks;
    renderer.hoodView = hood;
    renderer.resetVisuals(sim.getSnapshot());
    draw(false);
  }, hood);
  await page.waitForTimeout(235);
  const data = await capture(page, '57b', name, [
    '.mp-route',
    '.drive-meter',
    '.route-map',
    '.corner-call',
  ]);
  const { pixels } = inspect(dir, name);
  assert.equal(data.hood, hood);
  assert(data.calls > 0 && data.calls <= 100);
  for (const a of data.boxes)
    if (a) {
      assert.equal(pixels(a).player, 0, name + ' ' + a.query);
      for (const b of data.boxes)
        if (b && b !== a) assert(!intersect(a, b), name + ' ' + a.query + ' ' + b.query);
    }
}
try {
  if (!process.argv.includes('--solo'))
    for (const car of ['idr', 'one', 'evo'] as const) {
      const page = await site.open(car === 'one', car !== 'evo', 800);
      const start = await open(page, car, false, true, true);
      const down = await drive(page);
      console.log(car, 'down', down);
      assert(down.stage === 'turn' && down.wheels === 4 && Math.abs(down.speed) < 0.13);
      for (let i = 0; i < 2; i++) {
        await page.locator('.mp-next').waitFor();
        await page.screenshot({ path: dir + '/' + car + '-turn.jpg' });
        await page.locator('.mp-next').click();
        await page.waitForFunction(
          () =>
            window.passRun.trip?.stage === 'up' && window.driveHooks.sim.getSnapshot().tick === 0,
        );
        const next = await drive(page, -200);
        assert(next.total === down.total && next.energy === start.energy && next.best === null);
        if (!i) {
          await drive(page, 250);
          await page.keyboard.press('r');
          await page.waitForFunction(
            () =>
              window.passRun.trip?.stage === 'down' &&
              window.driveHooks.sim.getSnapshot().tick === 0,
          );
          assert.deepEqual(await drive(page, -200), start);
          assert.deepEqual(await drive(page), down);
        }
      }
      const up = await drive(page);
      console.log(car, 'up', up);
      assert(
        up.stage === 'complete' &&
          up.valid === 1 &&
          up.best === up.total &&
          Math.abs(up.total! / 120 - down.time - up.time) < 1e-9,
      );
      const entries = await page.evaluate(() =>
        Object.keys(localStorage).filter((k) => k.includes(':mountain:')),
      );
      assert(entries.length === 1 && entries[0]!.endsWith(':round-trip:v1'));
      await page.reload();
      const after = await open(page, car, false, true, true);
      assert(after.best === up.total && after.total === 0);
      rows.push({ car, start, down, up });
      await page.close();
      if (quick) break;
    }
  if (!process.argv.includes('--trip'))
    for (const up of [false, true])
      for (const [i, car] of legends.entries()) {
        const head = runs.find((b) => b.car === car && b.uphill === up)!;
        const gl = (i % 2 === 1) !== up,
          width = [800, 1440, 1920][i % 3]!;
        const stem = car + (up ? '-up' : '-down');
        const page = await site.open(gl, up, width);
        await open(page, car, up, false, i % 2 === 1);
        const row = await drive(page);
        console.log(stem, row.ticks, row.time.toFixed(4), row.energy);
        assert(row.ticks === head.ticks && row.time === head.time && row.energy === head.end);
        await page.waitForFunction(() => window.passRun.replay?.backedUp === true);
        const text = await page.evaluate((key) => localStorage.getItem(key), head.key);
        assert(text);
        await page.reload();
        const after = await open(page, car, up, false, i % 2 === 1);
        assert.equal(after.prior, row.time);
        const at = await drive(page, up ? 2190 : 7070);
        assert.equal(at.ghost, row.time);
        await shot(page, stem + '-chase', false);
        await shot(page, stem + '-hood', true);
        await page.evaluate(() => window.driveHooks.restart());
        assert.equal(await page.evaluate(() => window.passRun.clock.fault), 'recovery');
        assert.equal(await page.evaluate((key) => localStorage.getItem(key), head.key), text);
        rows.push({ stem, ...row });
        await page.close();
        if (quick) break;
      }
  if (!quick && !process.argv.includes('--trip'))
    for (const width of [800, 1440, 1920])
      for (const gl of [false, true])
        for (const night of [false, true]) {
          const page = await site.open(gl, gl, width);
          await open(page, 'evo', false, false, night);
          const row = await drive(page, 7070);
          const stem = [width, gl ? 'gl' : 'gpu', night ? 'night' : 'day'].join('-');
          await shot(page, stem, false);
          await shot(page, stem + '-hood', true);
          rows.push({ stem, ...row });
          await page.close();
        }
  if (!quick)
    writeFileSync(
      dir +
        '/' +
        (process.argv.includes('--trip')
          ? 'trips'
          : process.argv.includes('--solo')
            ? 'solo'
            : 'views') +
        '.json.gz',
      gzipSync(JSON.stringify(rows)),
    );
} finally {
  await site.close();
}
