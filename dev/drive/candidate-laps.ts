import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { chromium, type Page } from 'playwright';
import { SETTINGS_KEY } from '../../src/settings-store';
import { productId } from '../../src/shared/storage-keys';
import { trophyPrefix, parseTrophySlot } from '../../src/trophy-store';
import { trophyRoutes, type TrophyRoute } from '../../src/shared/trophies';
import { fleet, type CarId } from '../../src/shared/fleet';
import { uncachedNavigations } from '../art/served';
import { observeContest } from '../duel/watch';
import { installDrawCounter } from '../browser/draw-calls';
import { build, folder, hash, verifiedSite } from '../mountain/site';
import { currentKey } from './previous';

interface Reference {
  id: TrophyRoute;
  car: CarId;
  key: string;
  ticks: number;
  times: number[];
  gates: number[];
  path: string;
  input: string;
  record: string;
  ghost: string;
}

// Replay pedal and steering inputs through the session's 120 Hz step. The
// normal next frame must detect the finish and write both the lap and trophy.
async function replay(data: string) {
  const tape = new Float64Array(Uint8Array.from(atob(data), (x) => x.charCodeAt(0)).buffer);
  const count = tape.length / 3;
  const session = window.zipSession!;
  const { sim, challenge } = session;
  const state = sim.getSnapshot(),
    rev = sim.getPoseRevision();
  const run = challenge?.run;
  if (!run || state.tick !== 0 || run.completed) throw Error('Unexpected initial state');
  const trace = new Float64Array(count * 4);
  const input = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: 0,
    mouseSteerNorm: 0,
    freelookYaw: 0,
    freelookPitch: 0,
    isDigitalSteer: false,
    gearShiftRequest: 0 as const,
  };
  for (let i = 0; i < count; i++) {
    input.throttle = tape[3 * i]!;
    input.brake = tape[3 * i + 1]!;
    input.steer = tape[3 * i + 2]!;
    if (session.blocked() || run.completed) throw Error('Stopped early at ' + i);
    session.step(input);
    if (state.tick !== i + 1 || rev !== sim.getPoseRevision() || run.fault || run.lastFault)
      throw Error([i + 1, state.tick, run.fault, run.lastFault].join(':'));
    trace[4 * i] = state.position.x;
    trace[4 * i + 1] = state.position.y;
    trace[4 * i + 2] = state.position.z;
    trace[4 * i + 3] = state.speedMs;
  }
  const result = {
    ...challenge.place,
    ticks: state.tick,
    time: run.lastSeconds,
    finish: run.lastFinish,
    clean: run.clean,
  };
  const path = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', trace)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
  return { ...result, path };
}

// Read persistence through browser APIs, independently of the game codecs.
async function stored(page: Page, key: string) {
  const saved = await page.evaluate(
    async ({ key, dbName }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(dbName);
        req.onupgradeneeded = () => req.transaction!.abort();
        req.onerror = () => reject(req.error);
        req.onsuccess = () => resolve(req.result);
      });
      try {
        const raw = localStorage.getItem(key);
        return await new Promise<{ record: string; bytes: string }>((resolve, reject) => {
          const tx = db.transaction('laps', 'readonly');
          const req = tx.objectStore('laps').get(key);
          tx.onabort = () => reject(tx.error);
          tx.oncomplete = () => {
            const entry = req.result;
            const bytes: Uint8Array = entry?.ghost ?? entry;
            if (
              !raw ||
              !(bytes instanceof Uint8Array) ||
              (entry?.record && JSON.stringify(entry.record) !== raw)
            ) {
              reject(Error('No matching personal record for ' + key));
              return;
            }
            resolve({
              record: raw,
              bytes: btoa(Array.from(bytes, (n) => String.fromCharCode(n)).join('')),
            });
          };
        });
      } finally {
        db.close();
      }
    },
    { key, dbName: productId + '-replays' },
  );
  return { record: hash(saved.record), ghost: hash(Buffer.from(saved.bytes, 'base64')) };
}

const prior: { rows: { route: TrophyRoute; car: CarId; ticks: number; time: number }[] } =
  JSON.parse(gunzipSync(readFileSync('docs/data/drive/58b/earn-gpu.json.gz')).toString());
const quick = process.argv.includes('--quick');
const gl = process.argv.includes('--gl');
const name = 'laps-' + (gl ? 'gl' : 'gpu') + (quick ? '-quick' : '');
const inputDir = join(folder, 'solo');
const references = trophyRoutes.flatMap((route): Reference[] =>
  JSON.parse(gunzipSync(readFileSync(join(inputDir, route + '.json.gz'))).toString()),
);
assert.equal(references.length, 90);
const { manifest, serve } = verifiedSite();
const server = await serve();
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
const rows = [];
try {
  const proof = await uncachedNavigations(page, server.url);
  assert(proof);
  const detach = await observeContest(page, server.url, build);
  await page.addInitScript(installDrawCounter, gl);
  await page.addInitScript(
    ({ key, language }) => localStorage.setItem(key, JSON.stringify({ language, muted: true })),
    { key: SETTINGS_KEY, language: gl ? 'en' : 'ko' },
  );
  const open = async () => {
    await page.goto(server.url + '?seed=71');
    await page.locator('.title-city').waitFor();
    assert.equal(await page.locator('.title-trophies strong').textContent(), rows.length + '/90');
  };
  await open();
  for (const route of trophyRoutes) {
    for (const car of quick ? (['ff_compact', 'evo', 'gc8'] as const) : fleet) {
      const ref = references.find((r) => r.id === route && r.car === car)!;
      const expected = prior.rows.find((r) => r.route === route && r.car === car)!;
      assert.equal(ref.ticks, expected.ticks);
      assert.deepEqual(ref.times, [expected.time]);
      const tape = gunzipSync(readFileSync(join(inputDir, route + '-' + car + '.f64.gz')));
      assert.equal(hash(tape), ref.input);
      assert.equal(tape.length, ref.ticks * 24);
      const pass = route === 'down' || route === 'up';
      await page.keyboard.press('b');
      await page.locator('[data-pick="' + car + ':' + route + '"][data-owned=false]').click();
      await page.locator('.tc-go').click();
      await page.locator(pass ? '.mp-go' : '.ct-go').click();
      await page.locator(pass ? '.mp-route' : '.ct-clock').waitFor();
      await page.waitForFunction(() => !!window.zipSession?.challenge?.run);
      const result = await page.evaluate(replay, tape.toString('base64'));
      assert.deepEqual(result, {
        route,
        car,
        ticks: ref.ticks,
        finish: ref.ticks,
        time: ref.times[0],
        clean: 1,
        path: ref.path,
      });
      await page.waitForFunction(() => window.zipSession?.challenge?.receipt === 'first');
      assert(await page.evaluate((gl) => window.drawCount[gl ? 'webgl2' : 'webgpu'] > 0, gl));
      const id = route + ':' + car;
      const raw = await page.evaluate((k) => localStorage.getItem(k), trophyPrefix + id);
      const trophy = parseTrophySlot(raw!, id);
      assert(
        trophy &&
          trophy.count === 1 &&
          trophy.firstSeconds === result.time &&
          trophy.bestSeconds === result.time,
      );
      const key = currentKey(ref.key);
      const saved = await stored(page, key);
      assert.deepEqual(saved, { record: ref.record, ghost: ref.ghost });
      rows.push({ ...result, key, ...saved, input: ref.input, gates: ref.gates.length, trophy });
      console.log(name, rows.length, route, car, result.ticks, result.time);
      await open();
      assert.deepEqual(errors, []);
    }
  }
  await page.keyboard.press('b');
  await page.locator('.trophy-case').waitFor();
  const total = await page.locator('[data-pick][data-owned=true]').count();
  assert.equal(total, quick ? 15 : 90);
  const keys = await page.evaluate(
    (prefix) => Object.keys(localStorage).filter((k) => k.startsWith(prefix)),
    trophyPrefix,
  );
  assert.equal(keys.length, total);
  for (const row of rows)
    assert.deepEqual(await stored(page, row.key), { record: row.record, ghost: row.ghost });
  await page.screenshot({ path: join(folder, name + '.jpg'), quality: 92 });
  await detach();
  const receipt = await proof();
  assert.equal(receipt.zip, manifest.zip);
  const out = { browser: browser.version(), gl, receipt, rows, total, errors };
  writeFileSync(join(folder, name + '.json.gz'), gzipSync(JSON.stringify(out)));
  console.log(name, total, 'verified');
} catch (error) {
  console.error('After', rows.length, 'runs', errors, (await page.innerText('body')).slice(0, 400));
  throw error;
} finally {
  await browser.close();
  await server.close();
}
