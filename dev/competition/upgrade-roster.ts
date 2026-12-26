import { fleet } from '../../src/shared/fleet';
// Save each Road and Legends lap with the old production browser, then
// reopen the whole roster on the same origin after retiring from a race.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright';
import type { CircuitReplay } from '../../src/circuit-replay';
import { storedLap } from '../../src/circuit-store';
import { SETTINGS_KEY } from '../../src/settings-store';
import { encodeGhost } from '../../src/shared/circuit/ghost';
import { legends, type Legend } from '../../src/shared/circuit/legends';
import { courses, type CourseId } from '../../src/shared/circuit/setup';
import { formatTime } from '../../src/shared/circuit/timing';
import { isVehicleId, VEHICLE_PRESET_ORDER, type VehicleId } from '../../src/shared/presets';
import { servedFiles, uncachedNavigations } from '../art/served';
import { zipSite } from '../art/zip-site';
import { installDrawCounter } from '../browser/draw-calls';
import { graphicsError } from '../browser/graphics-errors';
import { installClock } from '../browser/keyboard';
import { recordInputs } from '../circuit/production-record';
import { framePeriod, navigatorFor, play, rest, waitFor } from '../legends/browser-input';
import { hash, recordControls } from '../legends/inputs';
import { withRelease, type Release } from '../legends/release-site';

const args = process.argv.slice(2);
const quick = args.includes('--quick');
const old = zipSite(process.env.REDLINE_PREVIOUS ?? 'artifacts/legends/rc1401');
assert.equal(old.manifest.zip, 'fa3c434951441bda55ec77065f1bcdadcdd6026ac01c7bb6b38532b760574534');

async function input(id: CourseId, model: VehicleId | Legend) {
  const fixed = !isVehicleId(model);
  const result = fixed
    ? await recordControls({ id, car: model, device: 'keyboard', laps: 1 })
    : await recordInputs(id, 0, 'keyboard', 3, model);
  const { key, axes, ghost, ticks } = result;
  const lap = 'best' in result ? result.best : result.expected;
  assert(lap);
  const record = JSON.stringify(storedLap(key, lap));
  return {
    axes,
    row: {
      model,
      fixed,
      key,
      ticks,
      time: lap.time,
      input: hash(Float64Array.from(axes)),
      record: hash(Buffer.from(record)),
      ghost: hash(ghost),
    },
  };
}
type Row = Awaited<ReturnType<typeof input>>['row'];

async function checkedStores(page: Page, rows: Row[]) {
  const actual = await page.evaluate(
    async (keys) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('redline-fare-replays');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      });
      try {
        const store = db.transaction('laps').objectStore('laps');
        const entries = await Promise.all(
          keys.map(
            (key) =>
              new Promise<{ key: string; record: string; ghost: number[] }>((resolve, reject) => {
                const request = store.get(key);
                request.onerror = () => reject(request.error);
                request.onsuccess = () => {
                  const item = request.result,
                    record = localStorage.getItem(key);
                  const bytes = item?.ghost ?? item;
                  if (
                    !record ||
                    !(bytes instanceof Uint8Array) ||
                    (key.includes(':legends:') && record !== JSON.stringify(item.record))
                  )
                    return reject(new Error('Missing or inconsistent lap ' + key));
                  resolve({ key, record, ghost: Array.from(bytes) });
                };
              }),
          ),
        );
        return entries;
      } finally {
        db.close();
      }
    },
    rows.map((r) => r.key),
  );
  const got = actual.map(({ key, record, ghost }) => ({
    key,
    record: hash(Buffer.from(record)),
    ghost: hash(Uint8Array.from(ghost)),
  }));
  assert.deepEqual(
    got,
    rows.map(({ key, record, ghost }) => ({ key, record, ghost })),
  );
  return hash(Buffer.from(JSON.stringify(got)));
}

async function verify(page: Page, url: string, release: Release, id: CourseId, backend: string) {
  const nav = navigatorFor(page, 'mouse');
  const select = page.locator('.ct-selects select').first();
  const choose = async (row: Row, prior: boolean) => {
    await page.click(
      '.ct-roster button:' + (row.fixed ? 'last-child' : prior ? 'first-child' : 'nth-child(2)'),
    );
    await page
      .locator('.ct-routes button')
      .nth(courses.findIndex((r) => r.id === id))
      .click();
    await select.selectOption(row.model);
    if (!prior && row.fixed) await page.click('.ct-reference .ct-choice button:nth-child(2)');
    await nav.launch();
  };
  const leave = async () => {
    await nav.pause();
    await nav.leave();
  };
  const checkBackend = async () =>
    assert.equal(
      await page.evaluate(() => {
        if (!window.drawCount.webgpu && !window.drawCount.webgl2) throw Error('No draws');
        return window.drawCount.webgpu ? 'webgpu' : 'webgl2';
      }),
      backend,
    );
  await page.addInitScript(installClock, framePeriod);
  await page.addInitScript(installDrawCounter, backend === 'webgl2');
  await page.addInitScript(
    (key) => localStorage.setItem(key, JSON.stringify({ language: 'en', muted: true })),
    SETTINGS_KEY,
  );
  await page.route(url + '**', (route) =>
    route.fulfill({
      path: join(old.site, route.request().url().slice(url.length).split('?')[0] || 'index.html'),
    }),
  );
  const previous = servedFiles(page, url, old.manifest);
  await page.goto(url);
  await nav.enter();
  assert.equal(await select.locator('option').count(), 8);
  const rows: Row[] = [];
  for (const models of [VEHICLE_PRESET_ORDER, legends]) {
    for (const model of quick ? models.slice(0, 1) : models) {
      const { axes, row } = await input(id, model);
      await choose(row, true);
      await play(page, { device: 'keyboard', axes });
      assert((await page.innerText('.ct-clock')).includes(formatTime(row.time)));
      await leave();
      await checkedStores(page, [row]);
      rows.push(row);
      console.log('Saved', backend, id, model, row.time);
    }
  }
  await checkBackend();
  const before = await checkedStores(page, rows);
  await page.waitForLoadState('networkidle');
  const original = {
    ...(await previous()),
    zip: old.manifest.zip,
    revision: old.manifest.revision,
    version: old.manifest.version,
  };
  await page.unrouteAll({ behavior: 'wait' });
  const proof = await uncachedNavigations(page, url);
  assert(proof);
  await page.goto(url);
  await nav.enter();
  assert.equal(await select.locator('option').count(), fleet.length);
  await page.click('.ct-race');
  await nav.launch();
  await page.evaluate(() => window.replayKeys(Array(240).fill('W')));
  await nav.pause();
  await page.click('.ct-retire');
  await waitFor(page, '.ct-result .ct-leave');
  await page.click('.ct-result .ct-leave');
  await waitFor(page, '.ct-menu');
  const retired = await checkedStores(page, rows);
  const stop = await release.observe(page, url, false);
  await page.goto(url);
  await nav.enter();
  const restored = [];
  for (const row of rows) {
    await choose(row, false);
    await page.waitForFunction(
      (key) => {
        const ghost = window.zipSession?.renderer['playback'] as CircuitReplay | undefined;
        return ghost?.['key'] === key && ghost.available;
      },
      row.key,
      { polling: 30, timeout: 12000 },
    );
    await rest(page);
    assert.equal(await page.innerText('.ct-ghost-source'), 'Personal ghost');
    assert((await page.innerText('.ct-clock')).includes(formatTime(row.time)));
    const loaded = await page.evaluate(() => {
      const replay = window.zipSession!.renderer['playback'] as CircuitReplay;
      const { time, samples } = replay['best']!;
      return { time, samples: Array.from(samples) };
    });
    assert.equal(loaded.time, row.time);
    const ghost = hash(
      encodeGhost(
        { time: loaded.time, samples: Int32Array.from(loaded.samples) },
        row.fixed ? row.key : undefined,
      ),
    );
    assert.equal(ghost, row.ghost);
    restored.push(ghost);
    await leave();
    console.log('Restored', backend, id, row.model);
  }
  await stop();
  await checkBackend();
  const after = await checkedStores(page, rows);
  assert(before === retired && before === after);
  return {
    id,
    backend,
    rows,
    original,
    before,
    retired,
    restored,
    after,
    candidate: await proof(),
  };
}

await withRelease(async (release, browser, url) => {
  const dir = join(release.root, quick ? 'upgrade-smoke' : 'upgrade-roster');
  mkdirSync(dir, { recursive: true });
  for (const { id } of courses)
    for (const backend of ['webgpu', 'webgl2']) {
      if (quick && (id !== 'gp' || backend !== 'webgpu')) continue;
      const path = join(dir, id + '-' + backend + '.json');
      if (args.includes('--resume') && existsSync(path)) {
        const prev = JSON.parse(readFileSync(path, 'utf8'));
        assert.equal(prev.candidate.zip, release.manifest.zip);
        assert.equal(prev.chrome, browser.version());
        assert.equal(prev.rows.length, quick ? 2 : 13);
        continue;
      }
      const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error' || graphicsError.test(message.text()))
          errors.push(message.text());
      });
      try {
        const report = await verify(page, url, release, id, backend);
        assert.deepEqual(errors, []);
        writeFileSync(
          path,
          JSON.stringify({ ...report, errors, chrome: browser.version(), tools: release.tools }),
        );
      } catch (e) {
        console.error(errors, (await page.innerText('body')).slice(-400));
        throw e;
      } finally {
        await page.close();
      }
    }
});
