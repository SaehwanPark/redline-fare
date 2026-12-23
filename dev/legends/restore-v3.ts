import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright';
import type { CircuitReplay } from '../../src/circuit-replay';
import { SETTINGS_KEY } from '../../src/settings-store';
import { encodeGhost } from '../../src/shared/circuit/ghost';
import { courses, type CourseId } from '../../src/shared/circuit/setup';
import { formatTime, type Lap } from '../../src/shared/circuit/timing';
import { VEHICLE_PRESET_ORDER, type VehicleId } from '../../src/shared/presets';
import { installClock, saveKey } from '../browser/keyboard';
import { installDrawCounter } from '../browser/draw-calls';
import { useLicense } from '../browser/licensed';
import { makeInput } from '../headless/scenarios';
import { framePeriod, navigatorFor, play, rest } from './browser-input';
import { inspectStored } from './best';
import { hash, recordControls } from './inputs';
import { auditPage, withRelease } from './release-site';
import type {} from '../art/zip-driver';

interface Original {
  id: CourseId;
  car: VehicleId;
  key: string;
  record: Lap;
  data: string;
  time: number;
  ghost: string;
  trace: string;
  splits: number[];
  entry: { ticks: number; input: string; poses: string; axes: string };
}

function origins(root: string) {
  return courses.flatMap(({ id }) => {
    const path = id + '.json';
    const rows: Original[] = JSON.parse(readFileSync(join(root, 'v3', path), 'utf8'));
    const published = JSON.parse(readFileSync(join('docs/data/legends/legacy', path), 'utf8'));
    assert.deepEqual(
      rows.map(({ car }) => car),
      VEHICLE_PRESET_ORDER,
    );
    const archive = rows.map(({ key, record, data, entry, ...row }) => {
      assert(key.includes(':' + id + ':') && key.includes(':3:' + row.car + ':Sport:'));
      assert.deepEqual(record.splits, row.splits);
      assert.equal(record.time, row.time);
      assert.equal(hash(Float64Array.from(record.trace)), row.trace);
      assert.equal(hash(Buffer.from(data, 'base64')), row.ghost);
      const bytes = Buffer.from(entry.axes, 'base64');
      assert.equal(bytes.length, entry.ticks * 24);
      assert.equal(hash(bytes), entry.input);
      return row;
    });
    assert.deepEqual(archive, published);
    return rows;
  });
}

// Install before opening the circuit menu. On the second pass read both
// stores without modifying either of them, including every compressed byte.
async function database(page: Page, rows: Original[], insert: boolean) {
  await page.evaluate(
    ({ rows, insert }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('redline-fare-replays', 1);
        open.onerror = () => reject(open.error);
        open.onupgradeneeded = () => open.result.createObjectStore('laps');
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('laps', insert ? 'readwrite' : 'readonly');
          const store = tx.objectStore('laps');
          for (const { key, record, data } of rows) {
            const bytes = Uint8Array.from(atob(data), (v) => v.charCodeAt(0));
            if (insert) {
              localStorage.setItem(key, JSON.stringify(record));
              store.add(bytes, key);
            } else {
              const query = store.get(key);
              query.onsuccess = () => {
                const actual: unknown = query.result;
                if (
                  localStorage.getItem(key) !== JSON.stringify(record) ||
                  !(actual instanceof Uint8Array) ||
                  actual.length !== bytes.length ||
                  actual.some((v, i) => v !== bytes[i])
                )
                  reject(new Error('Changed v3 record ' + key));
              };
            }
          }
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
          db.close();
        };
      }),
    { rows, insert },
  );
}

async function restore(page: Page, row: Original) {
  const nav = navigatorFor(page, 'mouse');
  await page.click('.ct-roster button:first-child');
  await page
    .locator('.ct-routes button')
    .nth(courses.findIndex((r) => r.id === row.id))
    .click();
  await page.locator('.ct-selects select').first().selectOption(row.car);
  await nav.launch();
  await page.waitForFunction(
    (k) => {
      const r = window.zipSession!.renderer['playback'] as CircuitReplay;
      return r?.['key'] === k && r.available;
    },
    row.key,
    { polling: 25 },
  );
  await rest(page);
  assert((await page.innerText('.ct-clock')).includes(formatTime(row.time)));
  const first = await page.evaluate(
    async ({ blank, axes }) => {
      const session = window.zipSession!;
      const replay = session.renderer['playback'] as CircuitReplay;
      const v = session.sim.getSnapshot();
      const controls = new Float64Array(Uint8Array.from(atob(axes), (c) => c.charCodeAt(0)).buffer);
      const poses = new Float64Array((controls.length / 3) * 7);
      if (v.tick) throw new Error('Unexpected initial tick ' + v.tick);
      const state: { read: Lap | null } = { read: null };
      const tick = replay.tick;
      replay.tick = function (v, clock) {
        state.read = clock.best;
        tick.call(this, v, clock);
        if (clock.fault || clock.lap > 1) throw new Error('Invalid prior lap approach');
      };
      try {
        for (let i = 0; i < controls.length; i += 3) {
          if (replay.lap) throw new Error('Early start at tick ' + v.tick);
          blank.throttle = controls[i]!;
          blank.brake = controls[i + 1]!;
          blank.steer = controls[i + 2]!;
          session.step(blank);
          if (v.tick !== i / 3 + 1 || v.totalCollisions || session.sim.getPoseRevision())
            throw new Error('Unexpected approach step ' + v.tick);
          const p = v.position,
            q = v.rotation;
          poses.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w], (v.tick - 1) * 7);
        }
      } finally {
        replay.tick = tick;
      }
      const lap = replay.lap;
      if (!lap || !state.read) throw new Error('Missing active prior lap ' + replay['key']);
      return {
        time: lap.time,
        samples: Array.from(lap.samples),
        record: state.read,
        elapsed: replay.elapsed,
        poses: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', poses.buffer))),
      };
    },
    { blank: makeInput(0, 0, 0, 0, false), axes: row.entry.axes },
  );
  const poses = Buffer.from(first.poses).toString('hex');
  assert.equal(poses, row.entry.poses);
  assert.deepEqual(first.record, row.record);
  assert.equal(first.time, row.time);
  assert(first.elapsed >= 0 && first.elapsed <= 1 / 120);
  const ghost = hash(encodeGhost({ time: first.time, samples: Int32Array.from(first.samples) }));
  assert.equal(ghost, row.ghost);
  await nav.pause();
  await nav.leave();
  return {
    key: row.key,
    time: first.time,
    ghost,
    trace: row.trace,
    elapsed: first.elapsed,
    entry: { ticks: row.entry.ticks, input: row.entry.input, poses },
  };
}

await withRelease(async (release, browser, url) => {
  const rows = origins(release.root);
  const t = await recordControls({ id: 'gp', car: 'evo', device: 'keyboard', laps: 1 });
  for (const fallback of [false, true]) {
    const backend = fallback ? 'webgl2' : 'webgpu';
    const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
    const nav = navigatorFor(page, 'mouse');
    const proof = auditPage(page, url);
    page.setDefaultTimeout(12000);
    try {
      await useLicense(page);
      await page.addInitScript(
        (key) => localStorage.setItem(key, JSON.stringify({ language: 'en' })),
        SETTINGS_KEY,
      );
      await page.addInitScript(installClock, framePeriod);
      await page.addInitScript(installDrawCounter, fallback);
      const stop = await release.observe(page, url, false);
      await page.goto(url);
      const career = () => page.evaluate((k) => localStorage.getItem(k), saveKey);
      const before = await career();
      assert(before);
      await database(page, rows, true);
      await nav.enter();
      const checked = [];
      for (const row of rows) {
        console.log(backend, row.id, row.car);
        checked.push(await restore(page, row));
      }
      assert.equal(
        await page.evaluate(() => (window.drawCount.webgpu ? 'webgpu' : 'webgl2')),
        backend,
      );
      await nav.choose(t);
      await nav.launch();
      await play(page, t);
      const legend = await inspectStored(page, t);
      await nav.pause();
      await nav.leave();
      const back = await restore(page, rows[0]!);
      await stop();
      assert.equal(back.ghost, checked[0]!.ghost);
      await database(page, rows, false);
      assert.equal(await career(), before);
      const report = {
        ...(await proof()),
        tools: release.tools,
        chrome: browser.version(),
        backend,
        checked,
        legend,
        back,
        unchanged: rows.length,
      };
      writeFileSync(
        join(release.root, 'v3', backend + '-restored.json'),
        JSON.stringify(report, null, 2) + '\n',
      );
    } catch (e) {
      console.error((await page.innerText('body')).slice(-450));
      await page.screenshot({ path: join(release.root, 'v3', backend + '-error.png') });
      throw e;
    } finally {
      await page.close();
    }
  }
});
