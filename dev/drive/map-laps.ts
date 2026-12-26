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
const rows = [];
try {
  for (const [index, id] of ['gp', 'north', 'south'].entries()) {
    if (process.argv.includes('--quick') && index) continue;
    const runs = [];
    for (const shown of [true, false]) {
      const page = await site.open(index === 1, !!index, 800);
      await page.keyboard.press('c');
      await page.locator('.ct-routes button').nth(index).click();
      await page.locator('.guide-mode').selectOption('detail');
      if (!shown) await page.locator('.map-switch input').uncheck();
      await page.locator('.ct-go').click();
      await page.locator('.ct-live').waitFor();
      const result = await page.evaluate(async (shown) => {
        const { sim, draw } = window.driveHooks,
          { clock, pilot, key, replay } = window.courseProbe;
        const state = sim.getSnapshot(),
          { track, loc } = clock;
        const cars = [{ spec: sim.getPreset(), state, loc }];
        const lines = [],
          time = [],
          tape = new Float64Array(240000 * 8);
        let markers = 0,
          frames = 0;
        while (clock.lap < 3 && state.tick < 240000) {
          const u = pilot.drive(cars, 0),
            k = state.tick * 8;
          tape[k] = u.throttle;
          tape[k + 1] = u.brake;
          tape[k + 2] = u.steer;
          const prev = clock.lap;
          window.driveStep(u);
          tape[k + 3] = loc.s;
          tape[k + 4] = state.position.x;
          tape[k + 5] = state.position.y;
          tape[k + 6] = state.position.z;
          tape[k + 7] = state.speedMs;
          if (clock.fault || clock.lastFault)
            throw Error('invalid ' + [track.id, state.tick, loc.s, clock.fault, clock.lastFault]);
          if (
            state.tick % 60 === 0 ||
            loc.s < 2 ||
            loc.s > track.length - 2 ||
            prev !== clock.lap
          ) {
            draw(false);
            frames++;
            if (shown) {
              const view = window.routeView;
              if (view.here !== loc.s || view.track !== track)
                throw Error('distance ' + state.tick);
              if (view.from <= 0 || view.to >= track.length) {
                if (!view.at(0)) throw Error('lost line ' + state.tick);
                if (lines.length && state.tick - lines.at(-1)!.tick === 1) {
                  const prior = lines.at(-1)!;
                  if (
                    prior.rx * view.rx + prior.rz * view.rz < 0.99 ||
                    Math.hypot(prior.x - view.px, prior.y - view.py) > 4
                  )
                    throw Error('discontinuity ' + state.tick);
                }
                lines.push({
                  tick: state.tick,
                  s: loc.s,
                  lap: clock.lap,
                  rx: view.rx,
                  rz: view.rz,
                  x: view.px,
                  y: view.py,
                });
              }
              if (
                clock.lap === 2 &&
                window.mapMarkers?.count === 1 &&
                window.mapMarkers.id[0] === 0
              )
                markers++;
            }
          }
          if (prev !== clock.lap && prev)
            time.push({ tick: state.tick, time: clock.last, splits: clock.lastSplits.slice() });
        }
        const lap = replay?.lap;
        if (clock.valid !== 2 || !lap || !localStorage.getItem(key))
          throw Error('lap ' + [clock.valid, lap?.time, key]);
        const path = await crypto.subtle.digest('SHA-256', tape.buffer.slice(0, state.tick * 64));
        const ghost = await crypto.subtle.digest('SHA-256', lap.samples.slice());
        return {
          frames,
          markers,
          lines,
          read: window.mapReads ?? 0,
          record: {
            ticks: state.tick,
            time,
            lap: localStorage.getItem(key),
            path: Array.from(new Uint8Array(path)),
            ghost: Array.from(new Uint8Array(ghost)),
          },
        };
      }, shown);
      if (shown) {
        assert(result.markers > 0 && result.lines.length > 6);
        await page.evaluate(() =>
          window.driveHooks.renderer.resetVisuals(window.driveHooks.sim.getSnapshot()),
        );
        await page.waitForTimeout(250);
        const name = id + '-ghost';
        const shot = await capture(page, '54b', name, [
          '.route-map',
          '.ct-clock',
          '.ct-banner>div',
          '.corner-call',
          '.drive-meter',
        ]);
        const { pixels } = inspect(dir, name);
        const map = shot.boxes[0]!;
        assert.deepEqual(pixels(map), { player: 0, ai: 0 });
        for (const box of shot.boxes.slice(1))
          if (box) assert(!intersect(map, box), JSON.stringify(shot));
        assert(
          await page.evaluate(
            () => window.mapMarkers?.count === 1 && window.mapMarkers.id[0] === 0,
          ),
        );
        await page.keyboard.press('g');
        await page.keyboard.press('g');
        await page.waitForFunction(() => window.mapMarkers?.count === 0);
      } else assert.equal(result.read, 0);
      runs.push(result);
      console.log(
        id,
        shown,
        result.record.ticks,
        result.record.time.map((t) => t.time),
        result.markers,
        result.read,
      );
      await page.close();
    }
    assert.deepEqual(runs[0]!.record, runs[1]!.record);
    const page = await site.open(false, true);
    await page.keyboard.press('c');
    await page.locator('.ct-routes button').nth(index).click();
    await page.locator('.ct-setup > .ct-choice:first-child button:last-child').click();
    await page.locator('.ct-go').click();
    await page.locator('.route-map').waitFor();
    const segment = await page.evaluate(() => {
      const h = window.driveHooks,
        v = h.sim.getSnapshot(),
        { clock, pilot, practice } = window.courseProbe;
      const m = window.routeView,
        initial = m.here;
      const cars = [{ spec: h.sim.getPreset(), state: v, loc: clock.loc }];
      let flags = 0;
      while (!practice!.done && v.tick < 30000) {
        window.driveStep(pilot.drive(cars, 0));
        if (v.tick % 60 === 0 || practice!.done) {
          h.draw(false);
          if (m.at(m.start)) flags |= 1;
          if (m.at(m.finish)) flags |= 2;
        }
      }
      const end = m.here,
        done = practice!.done;
      delete window.firstRoute;
      h.restart();
      h.draw(false);
      return {
        initial,
        end,
        done,
        flags,
        restart: window.firstRoute!.s,
        section: practice!.section,
        fault: practice!.fault,
      };
    });
    assert(
      segment.initial === segment.restart && segment.done && segment.flags === 3 && !segment.fault,
      JSON.stringify(segment),
    );
    await page.close();
    rows.push({ id, runs, segment });
  }
  if (rows.length === 3) writeFileSync(dir + '/laps.json.gz', gzipSync(JSON.stringify(rows)));
} finally {
  await site.close();
}
