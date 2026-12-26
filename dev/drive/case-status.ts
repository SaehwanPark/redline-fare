import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { lab, capture } from './lab';
import { courseProbe } from './map-circuit-probe';
import { trophyProbe } from './trophy-probe';
import { inspect, intersect } from './regions';

const folder = '59a/status';
const dir = 'artifacts/drive/' + folder;
const site = await lab([courseProbe, trophyProbe]);
const quick = process.argv.includes('--quick');
const views: object[] = [];
const runs = [];
try {
  for (const gl of quick ? [false] : [false, true]) {
    const page = await site.open(gl, gl, 800);
    const start = async () => {
      await page.keyboard.press('c');
      await page.locator('.guide-mode').selectOption('detail');
      await page.locator('.ct-go').click();
      await page.locator('.clean-status[data-state=ready]').waitFor();
    };
    const end = async (state: string) => {
      await page.locator('.clean-status[data-state="' + state + '"]').waitFor({ timeout: 3000 });
      for (const width of quick ? [800] : [800, 1440, 1920]) {
        await page.setViewportSize({
          width,
          height: width === 800 ? 500 : width === 1440 ? 900 : 1080,
        });
        for (const night of [false, true]) {
          await page.evaluate(
            ({ night, hood }) => {
              const h = window.driveHooks;
              h.renderer.circuitTime = night ? 'late_night' : 'midday';
              h.renderer['lightStage'] = undefined;
              h.renderer.hoodView = hood;
              h.renderer.resetVisuals(h.sim.getSnapshot());
              h.draw(false);
            },
            { night, hood: night !== gl },
          );
          const stem = [gl ? 'gl' : 'gpu', width, night ? 'night' : 'day', state].join('-');
          const data = await capture(page, folder, stem, [
            '.clean-status',
            '.meter-digits',
            '.meter-power',
            '.ct-clock',
            '.route-map',
            '.ct-buttons',
            '.ct-banner>div',
            '.corner-call',
            '.meter-status small',
          ]);
          const badge = data.boxes[0]!;
          const { pixels } = inspect(dir, stem);
          const obscured = pixels(badge);
          assert.deepEqual(obscured, { player: 0, ai: 0 });
          assert(data.boxes[1] && data.boxes[2] && data.calls <= 100);
          for (const other of data.boxes.slice(1))
            if (other) assert(!intersect(badge, other), stem + ' ' + other.query);
          assert.equal(await page.locator('.clean-status').getAttribute('data-state'), state);
          views.push({ ...data, stem, obscured });
        }
      }
      await page.setViewportSize({ width: 800, height: 500 });
    };
    await start();
    // Full right lock after the flying start. Continue on the same inputs
    // after the first fault, even when another contact follows it.
    const loss = await page.evaluate(() => {
      const h = window.driveHooks,
        v = h.sim.getSnapshot(),
        { pilot, clock } = window.courseProbe;
      const run = h.challenge!.run!;
      const field = [{ spec: h.sim.getPreset(), loc: clock.loc, state: v }];
      while ((!run.active || v.tick < 700) && v.tick < 2400)
        window.driveStep(pilot.drive(field, 0));
      const steerAt = v.tick;
      const u = pilot.drive(field, 0);
      u.steer = -1;
      u.throttle = 1;
      u.brake = 0;
      while (!run.fault && v.tick < 4800) window.driveStep(u);
      const first = run.fault,
        tick = run.failedAt;
      const stop = v.tick + 240;
      while (v.tick < stop) window.driveStep(u);
      h.draw(false);
      return {
        steerAt,
        tick,
        first,
        reason: run.fault,
        failedAt: run.failedAt,
        end: v.tick,
        active: run.active,
      };
    });
    console.log('failed challenge', gl, loss);
    assert(
      loss.first &&
        loss.first === loss.reason &&
        loss.tick === loss.failedAt &&
        loss.active &&
        loss.end >= loss.tick + 240,
    );
    await end(loss.first);
    assert.equal(await page.evaluate(() => window.awards.read().items.length), 0);
    await page.keyboard.press('Escape');
    await page
      .locator('.ct-stop button')
      .filter({ hasText: /처음부터 다시 시작|Restart session/ })
      .click();
    await page.locator('.clean-status[data-state=ready]').waitFor();
    await page.reload();
    await page.locator('.title-track').waitFor();
    await start();
    await page.evaluate(() => {
      document.body.dataset.arrivals = '0';
      document.addEventListener('animationstart', (e) => {
        if (e.animationName === 'cup-arrival')
          document.body.dataset.arrivals = String(Number(document.body.dataset.arrivals) + 1);
      });
    });
    const finishes = [];
    for (const [i, state] of ['active', 'first', 'repeat'].entries()) {
      const line = await page.evaluate((i) => {
        const h = window.driveHooks,
          v = h.sim.getSnapshot(),
          { pilot, clock } = window.courseProbe;
        const run = h.challenge!.run!;
        const field = [{ spec: h.sim.getPreset(), loc: clock.loc, state: v }];
        while ((!i ? v.tick < 3050 : run.completed < i) && v.tick < 70000)
          window.driveStep(pilot.drive(field, 0));
        h.draw(false);
        return {
          tick: v.tick,
          valid: clock.valid,
          clean: run.clean,
          at: run.lastFinish,
          seconds: run.lastSeconds,
          failed: run.lastFailedAt,
        };
      }, i);
      console.log(state, gl, line);
      assert.equal(line.clean, i);
      assert.equal(line.valid, i);
      await end(state);
      const arrivals = await page.evaluate(() => Number(document.body.dataset.arrivals));
      assert.equal(arrivals, Number(i > 0));
      if (i) finishes.push({ ...line, arrivals });
    }
    const collection = await page.evaluate(() => window.awards.read().items);
    assert.equal(collection.length, 1);
    assert.equal(collection[0]!.count, 2);
    assert.deepEqual(
      collection[0]!.finishes.map((t) => t[2]),
      finishes.map((l) => l.seconds),
    );
    runs.push({ loss, finishes });
    await page.close();
  }
  if (!quick) {
    assert.deepEqual(runs[0], runs[1]);
    writeFileSync(dir + '/status.json.gz', gzipSync(JSON.stringify({ runs, views })));
  }
} finally {
  await site.close();
}
