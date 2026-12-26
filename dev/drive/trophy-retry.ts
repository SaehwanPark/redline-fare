import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { lab, capture } from './lab';
import { trophyProbe } from './trophy-probe';
import { courseProbe } from './map-circuit-probe';
import { trophyPrefix } from '../../src/trophy-store';
import { inspect, intersect } from './regions';
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/drive/58b/retry';
const folder = relative('artifacts/drive', dir);
mkdirSync(dir, { recursive: true });
const site = await lab([courseProbe, trophyProbe]);
const rows = [];
try {
  for (const gl of [false, true]) {
    const page = await site.open(gl, gl);
    await page.keyboard.press('c');
    await page.locator('.ct-go').click();
    await page.locator('.ct-clock').waitFor();
    const outcome = await page.evaluate((prefix) => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k.startsWith(prefix)) throw new DOMException('Quota', 'QuotaExceededError');
        return write.call(this, k, v);
      };
      window.addEventListener(
        'retry-test',
        () => {
          Storage.prototype.setItem = write;
        },
        { once: true },
      );
      const h = window.driveHooks,
        v = h.sim.getSnapshot(),
        { clock, pilot } = window.courseProbe;
      const field = [{ spec: h.sim.getPreset(), loc: clock.loc, state: v }];
      while (!clock.valid && v.tick < 40000) window.driveStep(pilot.drive(field, 0));
      h.renderer.resetVisuals(v);
      h.draw(false);
      return [clock.valid, clock.lastTick, clock.last];
    }, trophyPrefix);
    assert.equal(outcome[0], 1);
    const button = page.locator('.trophy-retry');
    await button.waitFor();
    const result = await page.evaluate(() => [
      window.awards.read().items.length,
      window.awards.unsaved,
      window.awards.backup().items.length,
    ]);
    assert.deepEqual(result, [0, 1, 1]);
    for (const width of [800, 1440, 1920]) {
      await page.setViewportSize({
        width,
        height: width === 800 ? 500 : width === 1440 ? 900 : 1080,
      });
      for (const night of [false, true]) {
        const hood = night !== gl;
        await page.evaluate(
          ({ night, hood }) => {
            const h = window.driveHooks;
            h.renderer.circuitTime = night ? 'late_night' : 'midday';
            h.renderer['lightStage'] = undefined;
            h.renderer.hoodView = hood;
            h.renderer.resetVisuals(h.sim.getSnapshot());
            h.draw(false);
          },
          { night, hood },
        );
        const stem = (gl ? 'gl' : 'gpu') + '-' + width + (night ? '-night' : '-day');
        const data = await capture(page, folder, stem, [
          '.trophy-retry',
          '.drive-meter',
          '.meter-digits',
          '.ct-clock',
          '.route-map',
          '.ct-buttons',
          '.ct-banner>div',
          '.ct-hint',
          '.clean-status',
        ]);
        const retry = data.boxes[0]!;
        const { pixels } = inspect(dir, stem);
        assert.deepEqual(pixels(retry), { ai: 0, player: 0 });
        assert(data.boxes[1] && data.boxes[2] && data.calls <= 100);
        for (const other of data.boxes.slice(1))
          if (other) assert(!intersect(retry, other), stem + ' / ' + other.query);
        rows.push({ ...data, stem, obscured: pixels(retry) });
      }
    }
    await button.click();
    await page.waitForFunction(() => window.awards.unsaved === 1);
    assert.equal(await button.count(), 1);
    await page.evaluate(() => window.dispatchEvent(new Event('retry-test')));
    await button.focus();
    await button.press('Enter');
    await button.waitFor({ state: 'detached', timeout: 4000 });
    await page.waitForFunction(() => window.driveHooks.challenge?.receipt === 'first');
    await page.reload();
    await page.locator('.title-pass').waitFor();
    const { items } = await page.evaluate(() => window.awards.read());
    assert.equal(items.length, 1);
    assert.equal(items[0]!.count, 1);
    assert.equal(items[0]!.firstSeconds, outcome[2]);
    await page.close();
    console.log(gl ? 'WebGL2' : 'WebGPU', outcome, items[0]!.count);
  }
  writeFileSync(dir + '/retry.json.gz', gzipSync(JSON.stringify(rows)));
} finally {
  await site.close();
}
