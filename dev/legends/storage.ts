import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Browser } from 'playwright';
import { preview } from 'vite';
import { uncachedNavigations } from '../art/served';
import { installDrawCounter } from '../browser/draw-calls';
import { installClock, saveKey } from '../browser/keyboard';
import { useLicense } from '../browser/licensed';
import { sourceRevision } from '../headless/revision';
import { SETTINGS_KEY } from '../../src/settings-store';
import { formatTime } from '../../src/shared/circuit/timing';
import { storedLap } from '../../src/circuit-store';
import { recordControls } from './inputs';
import { framePeriod, navigatorFor, play, rest, waitFor } from './browser-input';
import { fixture, interruptLoads, quota } from './storage-faults';
import { inspectStored } from './best';

const root = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/legends/menu';
mkdirSync(root, { recursive: true });
const run = { id: 'gp', car: 'evo', device: 'keyboard', laps: 1 } as const;
const prior = await recordControls({ ...run, pace: 0.73 });
const t = await recordControls(run);
assert(prior.best!.time > t.best!.time && t.key === prior.key);
const best = formatTime(t.best!.time);
const previous = formatTime(prior.best!.time);

async function check(browser: Browser, url: string, fallback: boolean) {
  const backend = fallback ? 'webgl2' : 'webgpu';
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const proof = await uncachedNavigations(page, url);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const nav = navigatorFor(page, 'keyboard');
  const prefix = root + '/' + backend + '-storage';
  const shot = (name: string) => page.screenshot({ path: prefix + '-' + name + '.png' });
  const career = () => page.evaluate((k) => localStorage.getItem(k), saveKey);
  const primary = () => page.evaluate((k) => localStorage.getItem(k), t.key);
  const source = () => page.innerText('.ct-ghost-source');
  const clock = () => page.innerText('.ct-clock');
  const until = async (wanted: string) => {
    for (let i = 0; i < 80; i++) {
      await rest(page);
      const value = await clock();
      if (value.includes(wanted)) return value;
      await page.waitForTimeout(20);
    }
    throw new Error('Missing ' + wanted + ' in ' + (await clock()));
  };
  const open = async () => {
    await page.goto(url);
    await nav.enter();
  };
  const close = async () => {
    await nav.pause();
    await nav.leave();
  };
  const reload = async () => {
    await close();
    await open();
    await nav.launch();
  };
  try {
    await useLicense(page);
    await page.addInitScript(
      (key) => localStorage.setItem(key, JSON.stringify({ language: 'en' })),
      SETTINGS_KEY,
    );
    await page.addInitScript(installDrawCounter, fallback);
    await page.addInitScript(installClock, framePeriod);
    await open();
    const save = await career();
    assert(save);
    await nav.choose(t);
    await interruptLoads(page);
    await page.click('.ct-go');
    await waitFor(page, '.ct-error');
    await shot('offline');
    await nav.launch();
    await until('AI ghost unavailable');
    await shot('missing');
    await page.click('.ct-retry');
    await until('Game AI · ');
    const ai = await source();
    assert.equal(await primary(), null);
    assert.equal(
      await page.evaluate(() => (window.drawCount.webgpu ? 'webgpu' : 'webgl2')),
      backend,
    );
    const first = await play(page, prior);
    await until(previous);
    const original = await inspectStored(page, prior);
    await nav.ghost();
    await nav.ghost();
    assert.equal(await source(), 'Personal ghost');
    console.log(backend, 'Verified retries, personal lap', original.time);
    await close();
    const recovery = [];
    for (const problem of ['ghost', 'record', 'swapped', 'primary'] as const) {
      await fixture(page, prior, problem);
      await open();
      await nav.launch();
      const label = await source();
      if (problem === 'swapped') {
        assert.equal(label, 'After a valid lap');
        assert(!(await clock()).includes(previous));
      } else {
        assert((await clock()).includes(previous));
        assert.equal(
          label,
          problem === 'primary' ? 'Personal ghost' : 'Personal ghost unavailable',
        );
        if (problem === 'primary') {
          assert.equal(await primary(), '{');
          assert.deepEqual(await inspectStored(page, prior, prior.key + ':repair'), original);
        }
      }
      await nav.ghost();
      await until(ai);
      await nav.ghost();
      await nav.ghost();
      assert.equal(await source(), label);
      recovery.push({ problem, label, clock: await clock() });
      await close();
    }
    console.log(
      backend,
      'Corruption',
      recovery.map((r) => r.label),
    );
    const quotaResults = [];
    for (const mode of ['both', 'backup', 'primary'] as const) {
      await fixture(page, prior);
      await open();
      await nav.launch();
      assert.equal(await source(), 'Personal ghost');
      await quota(page, t.key, mode);
      const stats = await play(page, t);
      const notice = await until(
        mode === 'both'
          ? 'Lap not saved'
          : mode === 'backup'
            ? 'Ghost not saved'
            : 'Lap saved to backup',
      );
      assert(notice.includes(best));
      assert.equal(await source(), 'Personal ghost');
      await shot(mode);
      assert.deepEqual(
        JSON.parse((await primary())!),
        storedLap(t.key, mode === 'backup' ? t.best! : prior.best!),
      );
      await reload();
      const label = await source();
      const restored = await clock();
      assert(restored.includes(mode === 'both' ? previous : best));
      assert.equal(label, mode === 'backup' ? 'Personal ghost unavailable' : 'Personal ghost');
      if (mode === 'both') assert.deepEqual(await inspectStored(page, prior), original);
      if (mode === 'primary') await inspectStored(page, t);
      quotaResults.push({ mode, stats, notice, restored, label });
      console.log(backend, mode, label, 'OK');
      await close();
    }
    await open();
    await nav.launch();
    await nav.ghost();
    await until(ai);
    await page.keyboard.press('r');
    await rest(page);
    const retained = await inspectStored(page, t);
    assert.equal(await career(), save);
    assert.deepEqual(errors, []);
    writeFileSync(
      prefix + '.json',
      JSON.stringify(
        {
          revision: sourceRevision(),
          candidate: await proof?.(),
          chrome: browser.version(),
          backend,
          ai,
          first,
          original,
          recovery,
          quotaResults,
          retained,
          errors,
        },
        null,
        2,
      ) + '\n',
    );
  } catch (error) {
    console.error(backend, (await page.locator('body').innerText()).slice(-520), errors);
    await shot('failure');
    throw error;
  } finally {
    await page.close();
  }
}

const server = await preview({
  build: { outDir: process.env.DRIVE_BUILD_DIR ?? 'dist' },
  preview: { host: '127.0.0.1', port: 4217 },
});
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const fallback of [false, true])
    await check(browser, server.resolvedUrls!.local[0]!, fallback);
} finally {
  await browser.close();
  await server.close();
}
