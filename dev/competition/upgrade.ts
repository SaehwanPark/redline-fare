import { fleet } from '../../src/shared/fleet';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromeBuild } from '../browser/production';
import { installClock } from '../browser/keyboard';
import { installDrawCounter } from '../browser/draw-calls';
import { framePeriod, navigatorFor, play, rest } from '../legends/browser-input';
import { sourceRevision } from '../headless/revision';
import { SETTINGS_KEY } from '../../src/settings-store';
import { formatTime } from '../../src/shared/circuit/timing';
import { zipSite } from '../art/zip-site';
import { servedFiles, uncachedNavigations } from '../art/served';
import { competitionKeys, CompetitionBook } from '../../src/competition-store';
import { recordInputs } from '../circuit/production-record';
import { hash, recordControls } from '../legends/inputs';
import { inspectStored } from '../legends/best';

const root = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/upgrade';
mkdirSync(root, { recursive: true });
const old = zipSite(process.argv[2] ?? 'artifacts/legends/rc1401');
assert.equal(old.manifest.zip, 'fa3c434951441bda55ec77065f1bcdadcdd6026ac01c7bb6b38532b760574534');
const road = await recordInputs('gp', 0, 'keyboard');
const fixed = await recordControls({ id: 'gp', car: 'evo', device: 'keyboard', laps: 1 });
const next = await recordInputs('gp', 0, 'keyboard', 3, 'ff_exec');
await chromeBuild(async (browser, url, fallback) => {
  const backend = fallback ? 'webgl2' : 'webgpu';
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(16000);
  const nav = navigatorFor(page, 'mouse');
  const vehicle = page.locator('.ct-selects select').first();
  const open = async () => {
    await page.goto(url);
    await nav.enter();
  };
  const leave = async () => {
    await nav.pause();
    await nav.leave();
  };
  const snapshot = (list = [road.key, fixed.key]) =>
    page.evaluate(async (keys) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const r = indexedDB.open('redline-fare-replays');
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      try {
        return await Promise.all(
          keys.map(async (key) => {
            const raw = await new Promise<Uint8Array>((resolve, reject) => {
              const r = db.transaction('laps').objectStore('laps').get(key);
              r.onsuccess = () => resolve(r.result.ghost ?? r.result);
              r.onerror = () => reject(r.error);
            });
            return { lap: localStorage.getItem(key), bytes: Array.from(raw) };
          }),
        );
      } finally {
        db.close();
      }
    }, list);
  try {
    await page.addInitScript(installClock, framePeriod);
    await page.addInitScript(installDrawCounter, fallback);
    await page.addInitScript(
      (key) => localStorage.setItem(key, JSON.stringify({ language: 'en', muted: true })),
      SETTINGS_KEY,
    );
    await page.route(url + '**', (route) => {
      const path = route.request().url().slice(url.length).split('?')[0] || 'index.html';
      return route.fulfill({ path: join(old.site, path) });
    });
    const earlier = servedFiles(page, url, old.manifest);
    await open();
    assert.equal(await vehicle.locator('option').count(), 8);
    await nav.launch();
    await play(page, { device: 'keyboard', axes: road.axes });
    assert((await page.innerText('.ct-clock')).includes(formatTime(road.expected.time)));
    await leave();
    await nav.choose(fixed);
    await nav.launch();
    await play(page, fixed);
    await inspectStored(page, fixed);
    await leave();
    const before = await snapshot();
    const hashes = before.map((v) => hash(Uint8Array.from(v.bytes)));
    assert.deepEqual(hashes, [hash(road.ghost), hash(fixed.ghost)]);
    console.log(backend, '1.40.1 saved', hashes);
    await page.waitForLoadState('networkidle');
    const original = await earlier();
    await page.unrouteAll({ behavior: 'wait' });
    const proof = await uncachedNavigations(page, url);
    await open();
    assert.equal(await vehicle.locator('option').count(), fleet.length);
    assert.equal(await vehicle.inputValue(), fixed.car);
    for (let round = 0; round < 2; round++) {
      await page.click('.ct-roster button:nth-child(2)');
      assert.equal(await vehicle.inputValue(), road.car);
      assert((await page.innerText('.ct-measures')).includes(formatTime(road.expected.time)));
      await page.click('.ct-part:first-child button:last-child');
      assert(!(await page.innerText('.ct-measures')).includes(formatTime(road.expected.time)));
      await page.click('.ct-part:first-child button:first-child');
      await nav.launch();
      await rest(page);
      assert((await page.innerText('.ct-clock')).includes(formatTime(road.expected.time)));
      assert.equal(await page.innerText('.ct-ghost-source'), 'Personal ghost');
      await leave();
      await page.click('.ct-roster button:last-child');
      assert.equal(await vehicle.inputValue(), fixed.car);
      await nav.launch();
      if (!round) {
        await nav.ghost();
        await nav.ghost();
      }
      assert.equal(await page.innerText('.ct-ghost-source'), 'Personal ghost');
      assert((await page.innerText('.ct-clock')).includes(formatTime(fixed.best!.time)));
      await leave();
      assert.deepEqual(await snapshot(), before);
      if (!round) await open();
    }
    // Keep real 1.40.1 lap entries in both storage systems while writing
    // a competition result. Then create a third solo best in the same tab.
    const results = () =>
      page.evaluate((keys) => keys.map((k) => localStorage.getItem(k)), competitionKeys);
    assert.deepEqual(await results(), [null, null]);
    await page.click('.ct-events-link');
    await page.selectOption('.ct-crown-car', fixed.car);
    await nav.launch();
    await page.evaluate(() => window.replayKeys(Array(240).fill('W')));
    await nav.pause();
    await page.click('.ct-retire');
    await page.waitForFunction(() => !!document.querySelector('.ct-cup-score'), undefined, {
      polling: 50,
      timeout: 30000,
    });
    const slots = await results();
    const book = new CompetitionBook(() => ({
      getItem: (k) => slots[competitionKeys.findIndex((key) => key === k)] ?? null,
      setItem: () => assert.fail('Read only'),
      removeItem: () => assert.fail('Read only'),
    }));
    assert.equal(book.notice, 'saved');
    const heat = book.results.crown?.heats[0];
    assert.equal(heat?.times[0], 'retire');
    assert.equal(book.results.crown?.model, fixed.car);
    assert.deepEqual(await snapshot(), before);
    await open();
    await page.click('.ct-roster button:nth-child(2)');
    await vehicle.selectOption(next.car);
    await nav.launch();
    await play(page, { device: 'keyboard', axes: next.axes });
    await leave();
    const latest = await snapshot([next.key]);
    const third = hash(Uint8Array.from(latest[0]!.bytes));
    assert.equal(third, hash(next.ghost));
    await open();
    assert.deepEqual(await results(), slots);
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual(await snapshot([next.key]), latest);
    await page.click('.ct-events-link');
    assert.match(await page.innerText('.ct-event-card h2'), /Südschleife/);
    assert.deepEqual(errors, []);
    writeFileSync(
      join(root, backend + '-upgrade.json'),
      JSON.stringify({
        candidate: await proof?.(),
        original,
        isolation: { heat, third, key: next.key },
        revision: sourceRevision(),
        chrome: browser.version(),
        backend,
        zip: old.manifest.zip,
        hashes,
        keys: [road.key, fixed.key],
        inputs: [hash(Float64Array.from(road.axes)), fixed.input],
        rounds: 2,
        errors,
      }),
    );
  } catch (e) {
    console.error(errors, await page.innerText('body'));
    throw e;
  } finally {
    await page.close();
  }
});
