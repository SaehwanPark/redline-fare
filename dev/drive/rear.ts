import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import type { Page } from 'playwright';
import { lab, capture } from './lab';
import { positionCabin } from './cabin-tests';
import { inspect } from './regions';
import { installPad } from '../circuit/gamepad';
import { chooseGrid, chooseDuel, checkField } from './mixed-fields';

const quick = process.argv.includes('--quick');
const phase = quick ? '60b/rear-preview' : '60b/rear';
const dir = 'artifacts/drive/' + phase;
mkdirSync(dir, { recursive: true });
async function pursuit(page: Page, race: boolean) {
  await page.keyboard.press(race ? 'c' : 'h');
  const route = race ? 'mix-gp-8' : 'duel-down';
  if (race) {
    await chooseGrid(page, route);
    await page.locator('select:has(option[value=front])').selectOption('front');
  } else {
    await chooseDuel(page, route);
    await page.locator('.mp-role').selectOption('0');
  }
  await page.locator(race ? '.ct-go' : '.mp-go').click();
  await checkField(page, route);
  return page.evaluate((race) => {
    const game = race ? window.driveRace : window.driveBattle;
    const cars = game.field.cars,
      me = cars[0]!;
    for (let t = 0; t < 16000; t++) {
      const rolling = 'judge' in game && !game.judge.started;
      window.driveStep(rolling ? me.driver.roll(me, 12) : me.driver.drive(cars, 0));
      if (game.ticks < 240 || rolling || game.ticks % 12) continue;
      const p = me.state.position,
        q = me.state.rotation;
      const fx = 2 * (q.x * q.z + q.y * q.w),
        fz = 1 - 2 * (q.x * q.x + q.y * q.y);
      for (let index = 1; index < cars.length; index++) {
        const b = cars[index]!.state.position,
          dx = b.x - p.x,
          dz = b.z - p.z;
        const depth = dx * fx + dz * fz,
          lateral = dx * fz - dz * fx;
        if (depth > 7 && depth < 34 && Math.abs(lateral) < 0.48 * depth) {
          const h = window.driveHooks;
          h.renderer.resetVisuals(me.state);
          h.draw(false);
          return {
            ticks: game.ticks,
            tick: me.state.tick,
            index,
            depth,
            lateral,
            driver: { ...p },
            follower: { ...b },
            speed: me.state.speedKmh,
          };
        }
      }
    }
    throw Error(
      'No car behind within sight at ' +
        game.ticks +
        ' ' +
        JSON.stringify(cars.map((c) => [c.loc.s, c.state.speedKmh])),
    );
  }, race);
}
const site = await lab();
const rows = [];
try {
  for (const gl of quick ? [false] : [false, true])
    for (const race of [true, false]) {
      const page = await site.open(gl, gl !== race);
      try {
        const pad = await installPad(page);
        await page.reload();
        await page.locator('.title-pass').waitFor();
        const state = await pursuit(page, race);
        console.log(race ? 'race' : 'mountain', gl, state);
        for (const width of quick ? [800] : [800, 1440, 1920])
          for (const night of quick ? [false] : [false, true])
            for (const view of quick
              ? (['cockpit'] as const)
              : (['chase', 'hood', 'cockpit'] as const)) {
              const stem = [
                race ? 'race' : 'pass',
                gl ? 'gl' : 'gpu',
                width,
                night ? 'night' : 'day',
                view,
              ].join('-');
              await positionCabin(page, width, night, view, 70);
              if (night) await pad.hold(10, 1);
              else await page.keyboard.down('z');
              await page.locator('.rear-notice').waitFor();
              const sample = await capture(page, phase, stem, [
                '.rear-notice',
                '.meter-digits',
                '.meter-rpm',
                '.hud-gear',
                '.route-map',
                '.ct-duel-clock,.ct-race-clock',
              ]);
              const location = await page.evaluate((i) => {
                const renderer = window.driveHooks.renderer;
                const cam = renderer['cameraRig'].camera;
                const root = renderer['rivals'][i - 1]!['chassis'];
                const d = root.position
                  .clone()
                  .sub(renderer['interpPos'])
                  .applyQuaternion(renderer['interpQuat'].clone().invert());
                const projected = root.position.clone().project(cam);
                const road = document.querySelector('.drive-meter')!.getBoundingClientRect().top;
                if (
                  !renderer.view.rear ||
                  renderer.view.cabin?.group.visible ||
                  cam.fov !== 62 ||
                  !root.visible
                )
                  throw Error('Wrong camera');
                return {
                  x: ((projected.x + 1) * innerWidth) / 2,
                  y: ((1 - projected.y) * road) / 2,
                  road,
                  depth: d.z,
                  side: d.x,
                  ndc: projected.z,
                };
              }, state.index);
              const { pixels } = inspect(dir, stem);
              const { x, y, road } = location;
              const radius = (road / Math.max(1, location.depth - 3)) * 1.55;
              const visible = pixels({
                left: x - radius,
                right: x + radius,
                top: y - radius,
                bottom: y + radius,
                query: 'rear',
                text: '',
              });
              assert(
                Math.abs(location.depth - state.depth) < 0.55 &&
                  Math.abs(location.side - state.lateral) < 0.55,
                stem,
              );
              assert(
                location.ndc > 0 && location.ndc < 1 && x > 0 && x < width && y > 0 && y < road,
                stem,
              );
              assert(visible.ai > 50 && visible.player === 0, stem + ' ' + JSON.stringify(visible));
              for (const box of sample.boxes.slice(0, 4)) assert(box && pixels(box).ai === 0, stem);
              assert.equal(sample.tick, state.tick);
              assert(sample.calls <= 100, stem + ' ' + sample.calls);
              if (night) await pad.hold(10, 0);
              else await page.keyboard.up('z');
              await page.locator('.rear-notice').waitFor({ state: 'detached' });
              await page.waitForFunction((view) => {
                const h = window.driveHooks;
                return (
                  h.renderer.view.mode === view &&
                  !h.renderer.view.rear &&
                  h.renderer.view.fov === 70 &&
                  !!h.renderer.view.cabin?.group.visible === (view === 'cockpit')
                );
              }, view);
              rows.push({ stem, ...sample, state, location, visible });
            }
        await page.keyboard.down('z');
        await page.locator('.rear-notice').waitFor();
        await page.keyboard.press('Escape');
        await page.locator('.rear-notice').waitFor({ state: 'detached' });
        await page.keyboard.up('z');
      } finally {
        await page.close();
      }
    }
  writeFileSync(dir + '.json.gz', gzipSync(JSON.stringify(rows)));
  console.log(rows.length, 'glances and returns OK');
} finally {
  await site.close();
}
