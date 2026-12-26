import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { SETTINGS_KEY } from '../../src/settings-store';
import { COURSE_MAP_KEY } from '../../src/course-map-store';
import { lab, capture } from './lab';
import { mapProbe } from './map-probe';
import { inspect, intersect } from './regions';
const site = await lab([mapProbe]);
const quick = process.argv.includes('--quick');
const frames = [],
  transitions = [];
const subdir = process.argv.find((v) => v.startsWith('--folder='))?.slice(9) ?? '54a';
const folder = 'artifacts/drive/' + subdir;
mkdirSync(folder, { recursive: true });
try {
  for (const gl of quick ? [false] : [false, true]) {
    for (const up of [false, true]) {
      const en = up !== gl;
      const page = await site.open(gl, en, 800, { guide: false });
      const pref = await page.evaluate((k) => localStorage.getItem(k), SETTINGS_KEY);
      await page.keyboard.press('h');
      if (up) await page.locator('.mp-tabs button').nth(1).click();
      await page.locator('.mp-rule').selectOption('classic');
      await page.locator('.guide-mode').selectOption('detail');
      const name = (gl ? 'gl' : 'gpu') + (up ? '-up' : '-down');
      await page.screenshot({ path: folder + '/' + name + '-menu.png' });
      await page.locator('.mp-go').click();
      await page.locator('.route-map').waitFor();
      const initial = await page.evaluate(() => window.firstRoute!);
      assert(
        initial.s < 0 &&
          initial.rival! > initial.s &&
          initial.direction === (up ? 'reverse' : 'forward'),
        JSON.stringify(initial),
      );
      for (const active of [false, true]) {
        if (active)
          await page.evaluate((up) => {
            const game = window.driveBattle,
              me = game.field.cars[0]!;
            while (!game.judge.started && game.ticks < 2000)
              window.driveStep(me.driver.roll(me, 12));
            if (!game.judge.started) throw Error('start');
            for (let slot = 0; slot < 2; slot++) {
              const i = (up ? 914 : 2225) + slot * 5;
              game.field['physics'].stage(slot, i, 0, 32);
              const c = game.field.cars[slot]!;
              c.loc.update(c.state.position, i);
            }
            window.driveHooks.renderer.resetVisuals(me.state);
          }, up);
        for (const width of quick ? [800] : [800, 1440, 1920]) {
          await page.setViewportSize({
            width,
            height: width === 800 ? 500 : width === 1440 ? 900 : 1080,
          });
          for (const night of [false, true]) {
            const stem = [name, width, night ? 'night' : 'day', active ? 'bend' : 'start'].join(
              '-',
            );
            await page.evaluate(
              ({ night, hood }) => {
                const { renderer, draw } = window.driveHooks;
                renderer.circuitTime = night ? 'late_night' : 'midday';
                renderer['lightStage'] = undefined;
                renderer.hoodView = hood;
                draw(false);
              },
              { night, hood: night !== gl },
            );
            await page.waitForTimeout(300);
            const data = await capture(page, subdir, stem, [
              '.route-map',
              '.ct-clock',
              '.ct-banner>div',
              '.corner-call',
              '.drive-meter',
              '.mp-tip',
            ]);
            const map = await page.evaluate(() => {
              const view = window.routeView;
              const c = document.querySelector<HTMLCanvasElement>('.route-map canvas')!;
              const rgba = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
              let you = 0,
                ai = 0,
                road = 0;
              for (let i = 0; i < rgba.length; i += 4) {
                if (rgba[i] === 255 && rgba[i + 1] === 218 && rgba[i + 2] === 79) you++;
                if (rgba[i] === 255 && rgba[i + 1] === 135 && rgba[i + 2] === 85) ai++;
                if (rgba[i] === 151 && rgba[i + 1] === 255 && rgba[i + 2] === 237) road++;
              }
              return {
                you,
                ai,
                road,
                here: view.here,
                from: view.from,
                to: view.to,
                ahead: view.ahead,
                car: window.driveBattle.field.cars[0]!.loc.s,
                rival: window.driveBattle.field.cars[1]!.loc.s,
              };
            });
            const box = data.boxes[0]!;
            const { pixels } = inspect(folder, stem);
            const overlap = pixels(box),
              details = stem + ' ' + JSON.stringify({ map, overlap, boxes: data.boxes });
            assert(map.here === map.car && map.rival > map.here && map.rival <= map.to, details);
            assert(map.you > 60 && map.ai > 40 && map.road > 80, details);
            assert.deepEqual(overlap, { player: 0, ai: 0 }, details);
            for (const b of data.boxes.slice(1)) if (b) assert(!intersect(box, b), details);
            frames.push({ stem, ...data, map, overlap });
            if (quick) console.log(stem, map.you, map.ai, map.road, overlap);
          }
        }
      }
      const swap = await page.evaluate(() => {
        const game = window.driveBattle;
        const { judge, progress, route } = game;
        const a = progress[judge.leader]!,
          b = progress[judge.chaser]!;
        const end = route.to - route.from;
        judge.reset();
        a.distance = end - 8;
        b.distance = end - 20;
        a.finish = b.finish = -1;
        judge.advance(1, progress, false);
        b.distance = end;
        b.finish = 2;
        judge.advance(2, progress, true);
        a.distance = end;
        a.finish = 3;
        judge.advance(3, progress, false);
        if (judge.decision !== 'swap') throw Error('No swap');
        delete window.firstRoute;
        for (let i = 0; i < 150; i++) window.driveStep(game.field.cars[0]!.driver.input);
        window.driveHooks.draw(false);
        return {
          first: window.firstRoute!,
          s: game.field.cars[0]!.loc.s,
          rival: game.field.cars[1]!.loc.s,
          leader: judge.leader,
        };
      });
      assert(
        swap.first.s === swap.s &&
          swap.first.rival === swap.rival &&
          swap.s > swap.rival &&
          swap.leader === 0,
        JSON.stringify(swap),
      );
      transitions.push({ name, initial, swap });
      await page.keyboard.press('k');
      await page.locator('.route-map').waitFor({ state: 'detached' });
      const stopped = await page.evaluate(() => {
        const first = window.mapReads;
        for (let i = 0; i < 40; i++) window.driveHooks.draw(false);
        return window.mapReads - first;
      });
      assert.equal(stopped, 0);
      assert.equal(await page.evaluate((k) => localStorage.getItem(k), COURSE_MAP_KEY), 'false');
      assert.equal(await page.evaluate((k) => localStorage.getItem(k), SETTINGS_KEY), pref);
      await page.reload();
      await page.locator('.title-pass').waitFor();
      await page.keyboard.press('h');
      if (up) await page.locator('.mp-tabs button').nth(1).click();
      const check = page.locator('.map-switch input');
      assert(!(await check.isChecked()));
      await check.click();
      assert(await check.isChecked());
      await page.locator('.mp-go').click();
      await page.locator('.route-map').waitFor();
      const recovered = await page.evaluate(() => {
        window.mountDrive(2940);
        const old = window.routeView.here;
        delete window.firstRoute;
        window.driveHooks.restart();
        const s = window.mountDrive(-1000).s;
        return { old, first: window.firstRoute!, s };
      });
      assert(
        recovered.first.s === recovered.s &&
          recovered.s < recovered.old &&
          recovered.first.rival === null,
        JSON.stringify(recovered),
      );
      transitions.push({ name, recovered });
      if (!quick)
        for (const drill of ['entry', 'complex', 'switchbacks']) {
          await page.reload();
          await page.locator('.title-pass').waitFor();
          await page.keyboard.press('h');
          if (up) await page.locator('.mp-tabs button').nth(1).click();
          await page.locator('.mp-mode').selectOption(drill);
          await page.locator('.mp-go').click();
          await page.locator('.route-map').waitFor();
          const times = await page.evaluate(() => {
            const v = window.routeView,
              first = window.firstRoute!;
            window.mountDrive(-95);
            if (!v.at(v.start)) throw Error('start ' + [v.from, v.to, v.start]);
            const entry = window.mountDrive(5);
            const crossing = v.here;
            const end = window.mountDrive(2500);
            return {
              first,
              start: v.start,
              finish: v.finish,
              entry,
              crossing,
              end,
              here: v.here,
              flag: v.at(v.finish),
            };
          });
          assert(
            times.first.s < times.start &&
              times.entry.s === times.crossing &&
              times.end.done &&
              times.end.s === times.here &&
              times.here >= times.finish &&
              times.flag &&
              !times.end.fault,
            JSON.stringify(times),
          );
          transitions.push({ name, drill, times });
        }
      await page.close();
    }
    const page = await site.open(gl, gl);
    await page.keyboard.press('h');
    await page.locator('.mp-rule').selectOption('trip');
    await page.locator('.mp-go').click();
    await page.locator('.route-map').waitFor();
    await page.screenshot({ path: folder + '/' + (gl ? 'gl' : 'gpu') + '-trip.png' });
    const finish = await page.evaluate(() => {
      const down = window.mountDrive(10000);
      const view = window.routeView,
        s = view.here,
        max = view.to;
      delete window.firstRoute;
      return { s, max, down };
    });
    assert(finish.down.done && finish.down.trip?.stage === 'turn' && !finish.down.fault);
    assert(finish.s === finish.down.s && finish.max >= finish.s);
    await page.locator('.mp-next').click();
    await page.waitForFunction(() => window.routeView.track.direction === 'reverse');
    const fresh = await page.evaluate(() => ({
      first: window.firstRoute!,
      s: window.mountDrive(-1000).s,
    }));
    assert(
      fresh.first.direction === 'reverse' &&
        fresh.first.s === fresh.s &&
        fresh.s < 0 &&
        fresh.first.rival === null,
      JSON.stringify(fresh),
    );
    transitions.push({ gl, finish, fresh });
    await page.close();
  }
  if (!quick)
    writeFileSync(folder + '/maps.json.gz', gzipSync(JSON.stringify({ frames, transitions })));
  console.log('map frames', frames.length, 'switches', transitions.length);
} finally {
  await site.close();
}
