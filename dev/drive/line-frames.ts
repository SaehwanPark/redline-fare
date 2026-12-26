import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { lab } from './lab';
import { courseProbe } from './map-circuit-probe';
import { trophyPrefix } from '../../src/trophy-store';

// Separate a first ghost draw from the award, lap write, and physics work.
// Each combination starts with an empty Chrome storage partition.
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/drive/58b';
mkdirSync(dir, { recursive: true });
const site = await lab([courseProbe]);
try {
  const rows = [];
  for (let round = 0; round < 3; round++) {
    for (let r = 0; r < 4; r++) {
      const i = (r + round) % 4;
      const show = (i & 1) === 0,
        save = i < 2;
      const page = await site.open(true, true, 1440, { waitForFinish: true, muted: false });
      await page.keyboard.press('c');
      await page.locator('.guide-mode').selectOption('detail');
      await page.locator('select:has(option[value=late_night])').selectOption('late_night');
      await page.locator('.ct-go').click();
      await page.locator('.ct-clock').waitFor();
      await page.keyboard.press('Shift');
      const row = await page.evaluate(
        async ({ show, save, prefix }) => {
          const h = window.driveHooks,
            { clock, pilot, replay } = window.courseProbe;
          const v = h.sim.getSnapshot();
          const field = [{ spec: h.sim.getPreset(), loc: clock.loc, state: v }];
          const challenge = h.challenge!;
          let writeTick = 0,
            writeMs = 0,
            visible = 0;
          if (!save) challenge.capture = () => {};
          const set = Storage.prototype.setItem;
          Storage.prototype.setItem = function (k, val) {
            if (!k.startsWith(prefix)) return set.call(this, k, val);
            writeTick = v.tick;
            const start = performance.now();
            set.call(this, k, val);
            writeMs = performance.now() - start;
          };
          replay!.select(show ? 'personal' : 'off');
          while (v.tick < 26700) window.driveStep(pilot.drive(field, 0));
          h.renderer.resetVisuals(v);
          h.step = () => window.driveStep(pilot.drive(field, 0));
          const frames: number[][] = [];
          await new Promise<void>((resolve, reject) => {
            let last = 0;
            const until = performance.now() + 14000;
            const sampler = {
              measure(now: number) {
                if (performance.now() > until) return reject(Error('Did not cross the line'));
                if (!visible && h.renderer['ghostCar']?.['mesh'].visible) visible = v.tick;
                if (last && v.tick > 27250)
                  frames.push([v.tick, +(now - last).toFixed(2), h.renderer.stats.drawCalls]);
                last = now;
                if (v.tick > 27690) return resolve();
                requestAnimationFrame(sampler.measure);
              },
            };
            requestAnimationFrame(sampler.measure);
          });
          return {
            show,
            save,
            writeTick,
            writeMs,
            visible,
            finish: clock.lastTick,
            receipt: challenge.receipt,
            frames,
          };
        },
        { show, save, prefix: trophyPrefix },
      );
      assert.equal(row.finish, 27497);
      assert.equal(row.receipt, save ? 'first' : null);
      assert.equal(!!row.visible, show);
      assert.equal(!!row.writeTick, save);
      const worst = row.frames.reduce((a, b) => (a[1]! > b[1]! ? a : b));
      console.log(round, show, save, row.writeTick, row.writeMs.toFixed(2), row.visible, worst);
      rows.push({ round, ...row });
      await page.close();
    }
  }
  writeFileSync(dir + '/line-frames.json.gz', gzipSync(JSON.stringify(rows)));
} finally {
  await site.close();
}
