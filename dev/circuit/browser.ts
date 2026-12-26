import { graphicsError } from '../browser/graphics-errors';
import { sections } from '../../src/shared/circuit/practice';
import index from '../../src/data/generated/circuit-index.json';
import { installPad } from './gamepad';
import { storageFaults } from './storage';
import { withPreview } from './preview';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { SETTINGS_KEY } from '../../src/settings-store';
import { SAVE_KEY } from '../../src/progression-store';
import { useLicense } from '../browser/licensed';
import { courses } from '../../src/shared/circuit/setup';
import type {} from './probe';
const course = courses.find((c) => process.argv.includes('--track=' + c.id)) ?? courses[0];
const output = 'artifacts/browser/circuits/' + course.id;
mkdirSync(output, { recursive: true });
async function check(url: string, fallback: boolean) {
  const browser = await chromium.launch({ channel: 'chrome' });
  const backend = fallback ? 'gl' : 'gpu';
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    const pad = process.argv.includes('--storage') ? await installPad(page) : null;
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (graphicsError.test(m.text())) errors.push(m.text());
    });
    if (fallback) await useLicense(page);
    await page.addInitScript(
      ({ fallback, key }) => {
        if (fallback) Object.defineProperty(navigator, 'gpu', { value: undefined });
        localStorage.setItem(
          key,
          JSON.stringify({ language: fallback ? 'en' : 'ko', muted: true }),
        );
      },
      { fallback, key: SETTINGS_KEY },
    );
    const shot = async (name: string) => {
      await page.waitForTimeout(320);
      await page.screenshot({ path: output + '/' + backend + '-' + name + '.png' });
    };
    const save = () => page.evaluate((k) => localStorage.getItem(k), SAVE_KEY);
    await page.goto(url);
    await page.locator('.title-track').waitFor();
    const prior = await save();
    await page.click('.title-track');
    await page.locator('.ct-routes button').nth(courses.indexOf(course)).click();
    await page.locator('.ct-selects select').first().selectOption('rr_classic');
    assert(
      await page.evaluate(
        () => document.querySelector('.ct-go')!.getBoundingClientRect().bottom <= innerHeight,
      ),
    );
    await shot('setup');
    await page.route('**/circuits/*.json', (route) => route.abort(), { times: 1 });
    await page.click('.ct-go');
    await page.waitForSelector('.ct-error');
    await page.click('.ct-go');
    await page.waitForSelector('.ct-live');
    await shot('start');
    const drive = (lap: number, d: number) =>
      page.evaluate(([l, s]) => window.circuitProbe.drive(l!, s!), [lap, d]);
    const first = await drive(1, 80);
    assert.equal(first.lap, 1);
    await page.keyboard.press('p');
    await page.waitForSelector('.ct-stop');
    await shot('pause');
    assert.equal((await page.evaluate(() => window.circuitProbe.read())).tick, first.tick);
    await page.keyboard.press('r');
    assert.equal((await page.evaluate(() => window.circuitProbe.read())).speed, 0);
    await shot('invalid');
    const invalid = await drive(2, 8);
    assert.equal(invalid.lastFault, 'recovery', JSON.stringify(invalid));
    assert.equal(invalid.valid, 0);
    assert.equal(invalid.best, undefined);
    await page.keyboard.press('p');
    assert.equal(await page.locator('.ct-report tr .ct-loss[colspan="3"]').count(), 1);
    assert.equal(await page.locator('.ct-report tbody tr').count(), 1);
    await page.keyboard.press('p');
    const scenes =
      course.id === 'gp'
        ? [600, 2380, 4510]
        : course.id === 'south'
          ? [600, 1020, 3450, 3910, 5440, 6150, 7300]
          : [2240, 4550, 4930, 11990, 12060, 12140, 15100, 18900];
    const marker = course.id === 'gp' ? 1720 : course.id === 'north' ? 6950 : 2590;
    scenes.push(marker);
    scenes.sort((a, b) => a - b);
    for (const d of scenes) {
      await drive(2, d);
      await shot(String(d));
      if (d === marker) assert.match(await page.innerText('.ct-split'), /S1/);
      if (d === 600 || d === 12060 || d === 5440) {
        const before = await page.evaluate(() => window.circuitProbe.read());
        await page.keyboard.press('v');
        await page.waitForSelector('.ct-view[aria-pressed=true]');
        await shot('hood-' + d);
        await page.keyboard.press('v');
        await page.locator('.ct-view[data-view="cockpit"]').waitFor();
        await shot('cockpit-' + d);
        await page.keyboard.press('v');
        await page.locator('.ct-view[data-view="chase"]').waitFor();
        assert.deepEqual(await page.evaluate(() => window.circuitProbe.read()), before);
      }
      const clear = await page.evaluate(() => {
        const cue = document.querySelector('.ct-coach')?.getBoundingClientRect();
        const speed = document.querySelector('.ct-speed')!.getBoundingClientRect();
        return !cue || (cue.bottom < speed.top && cue.right <= innerWidth);
      });
      assert(clear, course.id + ' HUD ' + d);
    }
    const end = await drive(3, 5);
    assert.equal(end.valid, 1, JSON.stringify(end));
    assert.equal(end.best, end.time);
    await shot('finish');
    await page.keyboard.press('p');
    assert.equal(await page.locator('.ct-report tbody td').count(), 8);
    assert(
      await page.evaluate(() => {
        const modal = document.querySelector('.ct-stop section')!;
        return modal.scrollHeight <= modal.clientHeight && modal.scrollWidth <= modal.clientWidth;
      }),
    );
    await shot('splits');
    await page.keyboard.press('p');
    const ghost = () => page.evaluate(() => window.circuitProbe.ghost());
    const audio = await page.evaluate(() => window.circuitProbe.sound());
    assert(audio.every((b) => b.left > 0 && b.right > 0));
    assert(audio[3]!.right > audio[3]!.left * 2 && audio[4]!.left > audio[4]!.right * 2);
    assert(audio[1]!.left > audio[0]!.left && audio[2]!.left > audio[1]!.left);
    const recorded = await ghost();
    assert.equal(recorded.time, end.time);
    const crashes = [];
    if (course.id === 'south') {
      for (const d of [10, 3860, 5439]) {
        await drive(3, d);
        const crash = await page.evaluate(() => window.circuitProbe.crash());
        assert(crash.hits > 0, JSON.stringify(crash));
        await shot('contact-' + d);
        await page.keyboard.press('r');
        const recovery = await page.evaluate(() => window.circuitProbe.read());
        assert.equal(recovery.speed, 0);
        await shot('recovery-' + d);
        const next = await drive(3, crash.s + 110);
        assert.equal(next.fault, 'recovery');
        assert(next.s >= crash.s + 110 && next.s < crash.s + 111);
        assert.equal(next.best, end.best);
        crashes.push({ crash, recovery, next });
      }
    }
    const stats = await page.evaluate(() => window.circuitProbe.stats());
    assert(fallback ? stats.backendName.includes('WebGL2') : stats.backendName === 'WebGPU');
    assert(stats.drawCalls > 0 && stats.drawCalls <= 100);
    assert.equal(await save(), prior);
    await page.reload();
    await page.click('.title-track');
    await page.click('.ct-go');
    await page.waitForSelector('.ct-live');
    assert.equal((await page.evaluate(() => window.circuitProbe.read())).best, end.best);
    await page.waitForFunction(() => window.circuitProbe.ghost().available, {}, { timeout: 5000 });
    const approach = await drive(1, 35);
    await page.evaluate(() => window.circuitProbe.coast(175));
    const loaded = await ghost();
    assert.equal(loaded.bytes, recorded.bytes);
    assert.equal(loaded.time, end.time);
    await shot('ghost');
    const withGhost = await page.evaluate(() => window.circuitProbe.stats());
    await page.keyboard.press('p');
    await page.waitForTimeout(180);
    assert.deepEqual(await ghost(), loaded);
    await page.keyboard.press('p');
    await page.keyboard.press('g');
    await page.keyboard.press('g');
    await shot('ghost-off');
    const withoutGhost = await page.evaluate(() => window.circuitProbe.stats());
    assert.equal((await ghost()).bytes, 0);
    assert(
      withGhost.drawCalls <= 100 && withGhost.drawCalls > withoutGhost.drawCalls,
      JSON.stringify({ withGhost, withoutGhost }),
    );
    await page.keyboard.press('g');
    assert.deepEqual(await ghost(), loaded);
    await page.keyboard.press('p');
    await page.click('.ct-stop button:nth-last-child(2)');
    assert.equal((await page.evaluate(() => window.circuitProbe.read())).tick, 0);
    assert.equal((await ghost()).bytes, 0);
    await page.keyboard.press('g');
    await page.keyboard.press('g');
    assert.deepEqual(await drive(1, 35), approach);
    await page.evaluate(() => window.circuitProbe.coast(175));
    assert.equal((await ghost()).elapsed, loaded.elapsed);
    assert.equal((await ghost()).bytes, 0);
    await page.keyboard.press('g');
    assert.deepEqual(await ghost(), loaded);
    await page.keyboard.press('p');
    await page.click('.ct-stop button:last-child');
    await page.click('.ct-choice button:nth-child(2)');
    await page.click('.ct-go');
    await page.waitForSelector('.ct-live');
    assert.equal(await page.locator('.ct-sectors').count(), 0);
    await page.keyboard.press('p');
    await page.click('.ct-stop button:last-child');
    const lapSaves = () =>
      page.evaluate(() =>
        Object.keys(localStorage)
          .filter((k) => k.startsWith('drive-lets-drive:lap:'))
          .sort()
          .map((k) => localStorage.getItem(k)),
      );
    const preserved = await lapSaves();
    await page.click('.ct-setup > .ct-choice:first-child button:nth-child(3)');
    await page.waitForSelector('.ct-drills');
    assert(
      await page.evaluate(
        () => document.querySelector('.ct-go')!.getBoundingClientRect().bottom <= innerHeight,
      ),
    );
    await shot('practice-setup');
    await page.click('.ct-go');
    await page.waitForSelector('.ct-live');
    await shot('practice');
    const run = () => page.evaluate(() => window.circuitProbe.practice());
    const section = sections(course.id, index[course.id])[0]!;
    for (const [name, mark] of [
      ['entry', section.from],
      ['finish', section.to],
    ] as const) {
      await page.evaluate((d) => window.circuitProbe.practice(d), mark - 32);
      await shot('practice-' + name);
      assert((await page.evaluate(() => window.circuitProbe.stats())).drawCalls <= 100);
    }
    const drill = await run();
    await page.waitForSelector('.ct-result');
    assert.equal(await page.locator('.ct-speed-change').count(), 0);
    await shot('times');
    await page.keyboard.press('r');
    assert.deepEqual(await page.evaluate(() => window.circuitProbe.rest()), [0, 0, 0, 0, 0, 0]);
    assert.deepEqual(await run(), drill);
    assert.deepEqual(await lapSaves(), preserved);
    assert.deepEqual(
      await page.locator('.ct-speed-change').allTextContents(),
      Array(3).fill('0.0 km/h'),
    );
    await shot('retry');
    if (pad) {
      if (!(await page.locator('.ct-result .ct-go:focus').count())) await pad.tap(13);
      await pad.tap(13);
      assert.equal(await page.locator('.ct-to-attack:focus').count(), 1);
      await pad.tap(0);
    } else await page.click('.ct-to-attack');
    await page.waitForSelector('.ct-sectors');
    assert.equal((await page.evaluate(() => window.circuitProbe.read())).best, end.best);
    assert.deepEqual(await lapSaves(), preserved);
    await page.keyboard.press('p');
    await page.click('.ct-stop button:last-child');
    await page.click('.ct-back');
    await page.waitForSelector('.title-track');
    assert.equal(await save(), prior);
    const storage = pad ? await storageFaults(page) : undefined;
    assert.equal(await save(), prior);
    assert.deepEqual(errors, []);
    const result = {
      version: browser.version(),
      storage,
      audio,
      stats,
      invalid,
      end,
      crashes,
      drill,
      loaded,
      withGhost,
      withoutGhost,
    };
    writeFileSync(output + '/' + backend + '.json', JSON.stringify(result, null, 2));
    console.log(stats.backendName, stats.drawCalls, end);
    return { end, crashes, drill, loaded };
  } finally {
    await browser.close();
  }
}
await withPreview(async (url) => {
  const gpu = await check(url, false);
  const gl = await check(url, true);
  assert.deepEqual(gl, gpu);
});
