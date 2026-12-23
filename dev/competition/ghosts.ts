import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { candidateRun } from '../art/served';
import { chromeBuild } from '../browser/production';
import { installClock } from '../browser/keyboard';
import { installDrawCounter } from '../browser/draw-calls';
import { framePeriod, navigatorFor, rest } from '../legends/browser-input';
import { sourceRevision } from '../headless/revision';
import { SETTINGS_KEY } from '../../src/settings-store';
import { installPad } from '../circuit/gamepad';
import { courses, parseSetup } from '../../src/shared/circuit/setup';
import { legends } from '../../src/shared/circuit/legends';
import { VEHICLE_PRESET_ORDER, isVehicleId } from '../../src/shared/presets';
import { referenceFor } from '../../src/data/circuit-references';
import { formatTime } from '../../src/shared/circuit/timing';
import index from '../../src/data/generated/circuit-index.json';

const root = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/ghosts';
mkdirSync(root, { recursive: true });
await chromeBuild(async (browser, url, fallback) => {
  const backend = fallback ? 'webgl2' : 'webgpu';
  const page = await browser.newPage({
    viewport: { width: 800, height: 500 },
    reducedMotion: 'reduce',
  });
  const errors: string[] = [],
    requests: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (r.url().includes('/ghosts/')) requests.push(r.url().split('/').at(-1)!);
  });
  page.setDefaultTimeout(12000);
  const rows = [];
  const click = (s: string) => page.locator(s).evaluate((el: HTMLElement) => el.click());
  const menuMode = (i: number) =>
    click('.ct-setup>.ct-choice:first-child button:nth-child(' + i + ')');
  const nav = navigatorFor(page, 'mouse');
  const pad = navigatorFor(page, 'analog');
  const close = async () => {
    await nav.pause();
    await nav.leave();
  };
  try {
    await installPad(page);
    await page.addInitScript(installClock, framePeriod);
    await page.addInitScript(installDrawCounter, fallback);
    await page.addInitScript(
      ({ key, language }) => localStorage.setItem(key, JSON.stringify({ language, muted: true })),
      { key: SETTINGS_KEY, language: fallback ? 'en' : 'ko' },
    );
    const proof = candidateRun(page, url);
    await page.goto(url);
    await nav.enter();
    await click('.ct-part:nth-child(2) button:last-child');
    await click('.ct-road-ghost');
    for (const [i, { id }] of courses.entries()) {
      await click('.ct-routes button:nth-child(' + (i + 1) + ')');
      for (const car of [...VEHICLE_PRESET_ORDER, ...legends]) {
        const road = isVehicleId(car);
        const setup = parseSetup({ id, car, legend: car, group: road ? 'road' : 'legends' });
        const ref = referenceFor(setup, index[id].version)!;
        const prior = requests.length;
        const vehicle = page.locator('.ct-selects:not(.ct-section) select').first();
        await vehicle.selectOption(car);
        if (road) {
          assert.match(await page.innerText('.ct-road-ghost'), /Comfort/);
          assert.equal(await page.locator('.ct-upgraded').count(), 1);
        }
        if (!i && (car === VEHICLE_PRESET_ORDER[0] || car === legends[0])) {
          for (const j of [2, 3]) {
            await menuMode(j);
            await nav.launch();
            assert.equal(await page.locator('.ct-ghost,.ct-ghost-source').count(), 0);
            await close();
          }
          await menuMode(1);
        }
        assert.equal(requests.length, prior);
        await nav.launch();
        const source = page.locator('.ct-ghost-source');
        for (
          let n = 0;
          n < 100 && !(await source.innerText()).includes(formatTime(ref.time));
          n++
        ) {
          await page.waitForTimeout(20);
          await rest(page);
        }
        const label = await source.innerText();
        assert(label.includes(formatTime(ref.time)), label);
        assert.equal(label.includes('Comfort'), road);
        assert.equal(
          await page.evaluate(() => (window.drawCount.webgpu ? 'webgpu' : 'webgl2')),
          backend,
        );
        for (const device of ['keyboard', 'analog', 'mouse'] as const) {
          const cycle =
            device === 'analog'
              ? pad.ghost
              : device === 'mouse'
                ? nav.ghost
                : async () => {
                    await page.keyboard.press('g');
                    await rest(page);
                  };
          await cycle();
          assert.equal(await page.getAttribute('.ct-ghost', 'aria-pressed'), 'false');
          await cycle();
          assert.match(await source.innerText(), /After a valid lap|첫 유효 랩/);
          await cycle();
          assert.equal(await source.innerText(), label);
        }
        assert.deepEqual(requests.slice(prior), [ref.file]);
        await close();
        rows.push({ id, car, label, file: ref.file });
        console.log(backend, id, car, label);
      }
    }
    assert.equal(new Set(requests).size, 39);
    assert.equal(rows.length, 39);
    assert.deepEqual(errors, []);
    writeFileSync(
      root + '/' + backend + '-ghosts.json',
      JSON.stringify({
        candidate: await proof?.(),
        revision: sourceRevision(),
        chrome: browser.version(),
        backend,
        rows,
        requests,
        errors,
      }),
    );
  } catch (e) {
    console.error(requests, errors, await page.innerText('body'));
    await page.screenshot({ path: root + '/' + backend + '-ghost-error.png' });
    throw e;
  } finally {
    await page.close();
  }
});
