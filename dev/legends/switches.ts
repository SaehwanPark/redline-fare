import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SAVE_KEY } from '../../src/progression-store';
import { SETTINGS_KEY } from '../../src/settings-store';
import { VOICE_LIMIT } from '../../src/audio/audio-engine';
import { legends } from '../../src/shared/circuit/legends';
import { courses } from '../../src/shared/circuit/setup';
import { VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import { useLicense } from '../browser/licensed';
import { installDrawCounter } from '../browser/draw-calls';
import { watchResources } from './resources';
import { auditPage, withRelease } from './release-site';

// Each round includes every AI file, alternating time, and the eight
// road cars. Reuse the tab and origin, leaving no handles to prior scenes.
const tasks = [
  ...courses.flatMap(({ id }) => legends.map((car) => ({ car, id, fixed: true }))),
  ...VEHICLE_PRESET_ORDER.map((car, i) => ({
    car,
    id: courses[i % courses.length]!.id,
    fixed: false,
  })),
];
const quick = process.argv.includes('--quick');
const rounds = quick ? 1 : 3;

await withRelease(async (release, browser, url) => {
  const dir = join(release.root, quick ? 'quick-switches' : 'switches');
  mkdirSync(dir, { recursive: true });
  for (const fallback of [false, true]) {
    const backend = fallback ? 'webgl2' : 'webgpu';
    const file = join(dir, backend);
    const page = await browser.newPage({
      viewport: { width: 960, height: 600 },
      reducedMotion: 'reduce',
    });
    const proof = auditPage(page, url);
    const errors: string[] = [];
    page.on('console', (m) => {
      if (/too many active|context lost|uncaptured gpu/i.test(m.text())) errors.push(m.text());
    });
    const cdp = await page.context().newCDPSession(page);
    // waitForSelector returns an ElementHandle even when the caller ignores
    // it. Retaining a detached HUD keeps its callbacks and scene alive.
    const wait = (selector: string) => page.locator(selector).waitFor({ timeout: 12000 });
    const ledger = () => page.evaluate(() => window.resources());
    const footprint = async () => {
      const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage');
      const { nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters');
      return { usedSize, backingStorageSize, nodes, jsEventListeners };
    };
    const saved = () =>
      page.evaluate((keys) => keys.map((s) => localStorage.getItem(s)), [SAVE_KEY, SETTINGS_KEY]);
    const rows = [];
    try {
      await useLicense(page);
      await page.addInitScript(installDrawCounter, fallback);
      await page.addInitScript(
        (key) =>
          localStorage.setItem(
            key,
            JSON.stringify({
              muted: false,
              language: 'en',
              mix: { radio: 0 },
            }),
          ),
        SETTINGS_KEY,
      );
      await page.goto(url);
      await page.click('.title-track');
      await wait('.ct-menu');
      const before = await saved();
      assert(before.every(Boolean));
      await page.evaluate(watchResources, !fallback);
      await cdp.send('HeapProfiler.collectGarbage');
      const baseline = await footprint();
      for (let round = 1; round <= rounds; round++) {
        for (const [i, task] of tasks.entries()) {
          if (quick && ![0, 1, 2, 3, 4, 15].includes(i)) continue;
          const { id, car, fixed } = task;
          const time = i % 2 ? 'late_night' : 'midday';
          await page
            .locator('.ct-roster button')
            .nth(1 + Number(fixed))
            .click();
          await page
            .locator('.ct-routes button')
            .nth(courses.findIndex((c) => c.id === id))
            .click();
          const selects = page.locator('.ct-selects select');
          await selects.first().selectOption(car);
          await selects.last().selectOption(time);
          const prior = await ledger();
          await page.click('.ct-go');
          await wait('.ct-live');
          if (fixed)
            await page.locator('.ct-ghost-source').filter({ hasText: 'Game AI ·' }).waitFor();
          await page.keyboard.down('w');
          await page
            .locator('.ct-speed strong')
            .filter({ hasText: /[1-9]/ })
            .waitFor({ timeout: 6000 });
          await page.keyboard.up('w');
          await page.keyboard.press('v');
          const playing = await ledger();
          assert.equal(playing.audio.active, 1);
          const voices = playing.sample.active + playing.oscillator.active;
          assert.equal(voices, VOICE_LIMIT - 1);
          assert(
            playing.texture.created > prior.texture.created &&
              playing.buffer.created > prior.buffer.created,
          );
          assert(playing[fallback ? 'gl' : 'device'].active > 0);
          const live = await footprint();
          await page.keyboard.press('p');
          await wait('.ct-stop');
          await page.click('.ct-stop button:last-child');
          await wait('.ct-menu');
          await page.waitForTimeout(170);
          assert.equal(await page.locator('canvas').count(), 0);
          assert.deepEqual(await saved(), before);
          const afterExit = await ledger();
          await cdp.send('HeapProfiler.collectGarbage');
          await page.waitForTimeout(75);
          await cdp.send('HeapProfiler.collectGarbage');
          const menu = await footprint(),
            retired = await ledger();
          const row = { round, id, car, time, playing, afterExit, retired, live, menu };
          rows.push(row);
          console.log(
            backend,
            round,
            id,
            car,
            menu.usedSize,
            menu.jsEventListeners,
            Object.values(retired)
              .map((c) => c.active)
              .join('/'),
          );
          assert.equal(retired.audio.disposed, rows.length);
          assert.equal(retired.audio.active + retired.sample.active + retired.oscillator.active, 0);
        }
      }
      const report = {
        ...(await proof()),
        tools: release.tools,
        chrome: browser.version(),
        backend,
        quick,
        baseline,
        rows,
        warnings: errors,
      };
      writeFileSync(file + '.json', JSON.stringify(report, null, 2) + '\n');
      assert.deepEqual(errors, []);
      const last = rows.at(-1)!;
      assert(Object.values(last.retired).every((c) => !c.active));
      if (!quick) {
        assert.equal(rows.length, rounds * tasks.length);
        const prior = rows.at(-1 - tasks.length)!;
        assert.equal(last.menu.jsEventListeners, prior.menu.jsEventListeners);
      }
    } catch (e) {
      writeFileSync(
        file + '-partial.json',
        JSON.stringify({ rows, errors, ledger: await ledger() }),
      );
      await page.screenshot({ path: file + '-error.png' });
      throw e;
    } finally {
      await page.close();
    }
  }
});
