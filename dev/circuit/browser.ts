import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SETTINGS_KEY } from '../../src/settings-store';
import { SAVE_KEY } from '../../src/progression-store';
import { useLicense } from '../browser/licensed';
import { courses } from '../../src/shared/circuit/setup';
import type {} from './probe';
const course = courses.find((c) => process.argv.includes('--track=' + c.id)) ?? courses[0];
const outDir = mkdtempSync(join(tmpdir(), 'redline-circuit-'));
const output = 'artifacts/browser/circuits/' + course.id;
mkdirSync(output, { recursive: true });
async function check(url: string, fallback: boolean) {
  const browser = await chromium.launch({ channel: 'chrome' });
  const backend = fallback ? 'gl' : 'gpu';
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (/validation error|shader error/i.test(m.text())) errors.push(m.text());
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
    const scenes =
      course.id === 'gp'
        ? [600, 2380, 4510]
        : course.id === 'south'
          ? [600, 1020, 3450, 3910, 5440, 6150, 7300]
          : [2240, 4550, 4930, 11990, 12060, 12140, 15100, 18900];
    for (const d of scenes) {
      await drive(2, d);
      await shot(String(d));
    }
    const end = await drive(3, 5);
    assert.equal(end.valid, 1, JSON.stringify(end));
    assert.equal(end.best, end.time);
    await shot('finish');
    const ghost = () => page.evaluate(() => window.circuitProbe.ghost());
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
          .filter((k) => k.startsWith('redline-fare:lap:'))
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
    const drill = await run();
    await page.waitForSelector('.ct-result');
    await shot('times');
    await page.keyboard.press('r');
    assert.deepEqual(await page.evaluate(() => window.circuitProbe.rest()), [0, 0, 0, 0, 0, 0]);
    assert.deepEqual(await run(), drill);
    assert.deepEqual(await lapSaves(), preserved);
    await shot('retry');
    await page.click('.ct-to-attack');
    await page.waitForSelector('.ct-sectors');
    assert.equal((await page.evaluate(() => window.circuitProbe.read())).best, end.best);
    assert.deepEqual(await lapSaves(), preserved);
    await page.keyboard.press('p');
    await page.click('.ct-stop button:last-child');
    await page.click('.ct-back');
    await page.waitForSelector('.title-track');
    assert.equal(await save(), prior);
    assert.deepEqual(errors, []);
    const result = {
      version: browser.version(),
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
try {
  await build({
    logLevel: 'error',
    build: { outDir },
    plugins: [
      {
        name: 'circuit-test-only',
        enforce: 'pre',
        transform(code, id) {
          if (id.endsWith('/src/center-session.ts'))
            return code.replace(
              '  const { sim, renderer } = hooks;',
              '  window.circuitHooks=hooks;const { sim, renderer } = hooks;',
            );
          if (id.endsWith('/src/circuit-session.tsx'))
            return (
              "import {attach} from '/dev/circuit/probe.ts';\n" +
              code.replace(
                'draw(false)',
                'attach(window.circuitHooks,()=>clock,replay);draw(false)',
              )
            );
        },
      },
    ],
  });
  const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 4198 } });
  try {
    const url = server.resolvedUrls!.local[0]!;
    const gpu = await check(url, false);
    const gl = await check(url, true);
    assert.deepEqual(gl, gpu);
  } finally {
    await server.close();
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
