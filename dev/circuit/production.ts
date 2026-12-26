import { candidateRun } from '../art/served';
import { zipSite } from '../art/zip-site';
import { observeLaps } from './lap-observer';
import { graphicsError } from '../browser/graphics-errors';
import { recordInputs } from './production-record';
import { SETTINGS_KEY } from '../../src/settings-store';
import { installClock, saveKey } from '../browser/keyboard';
import { installDrawCounter } from '../browser/draw-calls';
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { preview } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { isVehicleId } from '../../src/shared/presets';
import { courses } from '../../src/shared/circuit/setup';
import { sourceRevision } from '../headless/revision';
import { installPad } from './gamepad';

const args = process.argv.slice(2);
const candidate = process.env.DRIVE_CANDIDATE;
const capture = args.includes('--poses');
assert(!capture || candidate, 'Pose checks require a verified ZIP');
const option = (k: string) => args.find((a) => a.startsWith('--' + k + '='))?.split('=')[1];
const car = option('car');
assert(car === undefined || isVehicleId(car), 'Unknown road car');
const track = option('track') ?? 'gp';
const route = courses.find((c) => c.id === track);
assert(route);
const device = option('device') ?? 'pad';
assert(device === 'pad' || device === 'keyboard' || device === 'mouse');
const minutes = Number(option('minutes') ?? 0);
assert(Number.isFinite(minutes) && minutes >= 0);
const refresh = args.includes('--refresh');
assert(!refresh || (device === 'pad' && !minutes), '--refresh uses the single-lap pad test');
// Each 100 ms sample starts on a frame boundary at all four refresh rates.
// Holding the same stick and trigger values preserves the 120 Hz input stream.
const inputHz = refresh ? 10 : device === 'pad' ? 40 : 60;
const folder =
  option('out') ??
  'artifacts/browser/circuit-production/' +
    route.id +
    (car ? '-' + car : '') +
    (device === 'pad' ? '' : '-' + device) +
    (minutes ? '-' + minutes + 'min' : refresh ? '-refresh' : '');
const revision = sourceRevision();
mkdirSync(folder, { recursive: true });
const tape = await recordInputs(route.id, minutes * 60, device, refresh ? 12 : 3, car);
console.log('reference', device, route.id, tape.car, tape.seconds, tape.laps, tape.ghost.length);
writeFileSync(join(folder, device + '.f64.gz'), gzipSync(new Float64Array(tape.axes)));
const server = await preview({
  build: { outDir: process.env.DRIVE_BUILD_DIR ?? 'dist' },
  preview: { host: '127.0.0.1', port: 4197 },
});
const url = server.resolvedUrls!.local[0]!;
async function check(fallback: boolean, hz: number) {
  const prefix = (fallback ? 'gl' : 'gpu') + (refresh ? '-' + hz + 'hz' : '');
  // Round up to a nanosecond to avoid missing a fixed step due to RAF clock drift.
  const period = Math.ceil(1e9 / hz) / 1e6;
  const repeats = hz / inputHz;
  assert(Number.isInteger(repeats) && repeats >= 1);
  const values = refresh
    ? Array.from(
        { length: tape.axes.length * repeats },
        (_, i) => tape.axes[3 * Math.floor(i / (3 * repeats)) + (i % 3)]!,
      )
    : tape.axes;
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
    const errors: string[] = [];
    const proof = candidateRun(page, url!);
    const stop = capture && candidate ? await zipSite(candidate).observe(page, url!, false) : null;
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('crash', () => errors.push('crash'));
    page.on('console', (m) => {
      if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
    });
    if (device === 'pad') await installPad(page);
    if (device === 'mouse')
      await page.addInitScript(
        (key) => localStorage.setItem(key, JSON.stringify({ scheme: 'mouse_steer' })),
        SETTINGS_KEY,
      );
    await page.addInitScript(installClock, period);
    await page.addInitScript(installDrawCounter, fallback);
    const wait = (selector: string) =>
      page.waitForFunction((s) => document.querySelector(s) !== null, selector, { polling: 35 });
    await page.goto(url);
    await wait('.title-track');
    const career = () => page.evaluate((k) => localStorage.getItem(k), saveKey);
    const before = await career();
    await page.evaluate(() => document.querySelector<HTMLButtonElement>('.title-track')!.click());
    await wait('.ct-routes');
    await page.evaluate(
      ({ i, car }) => {
        document.querySelectorAll<HTMLButtonElement>('.ct-routes button')[i]!.click();
        const select = document.querySelector<HTMLSelectElement>('.ct-selects select')!;
        select.value = car;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        document.querySelector<HTMLButtonElement>('.ct-go')!.click();
      },
      { i: courses.indexOf(route!), car: tape.car },
    );
    await wait('.ct-live');
    if (stop) {
      await stop();
      await page.evaluate(observeLaps, tape.ticks);
    }
    if (device === 'mouse')
      await page.evaluate(() => {
        document
          .querySelector('canvas')!
          .dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, buttons: 1 }));
      });
    const backend = await page.evaluate(() => {
      window.replayKeys(['', '', '']);
      return window.drawCount.webgpu ? 'webgpu' : 'webgl2';
    });
    assert.equal(backend, fallback ? 'webgl2' : 'webgpu');
    let calls = 0,
      peakAt = 0,
      drawn = 0;
    const samples = [];
    const started = Date.now();
    for (let i = 0; i < values.length; i += 360) {
      const r = await page.evaluate(
        async ({ axes, period, device }) => {
          const pad = device === 'pad' ? navigator.getGamepads()[0]! : null;
          const counts = window.drawCount;
          const start = performance.now();
          let max = 0,
            at = 0,
            min = Infinity;
          for (let i = 0; i < axes.length; i += 3) {
            const wait = start + (1 + i / 3) * period - performance.now();
            if (wait > 0) await new Promise((r) => setTimeout(r, wait));
            else if (!period && i % 30 === 0) await new Promise((r) => setTimeout(r, 0));
            const axis = axes[i]!,
              throttle = axes[i + 1]!,
              brake = axes[i + 2]!;
            let keys = '';
            if (pad) {
              Object.assign(pad.axes, { 0: axis });
              Object.assign(pad.buttons[7]!, { value: throttle, pressed: throttle > 0 });
              Object.assign(pad.buttons[6]!, { value: brake, pressed: brake > 0 });
            } else {
              keys = (throttle ? 'W' : '') + (brake ? 'S' : '');
              if (device === 'keyboard') keys += axis > 0 ? 'A' : axis < 0 ? 'D' : '';
              else if (axis)
                window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, movementX: axis }));
            }
            const before = counts.webgpu + counts.webgl2;
            window.replayKeys([keys]);
            const calls = counts.webgpu + counts.webgl2 - before;
            if (calls > max) {
              max = calls;
              at = i / 3;
            }
            min = Math.min(min, calls);
          }
          const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
            ?.usedJSHeapSize;
          return {
            max,
            at,
            min,
            heap,
            hud: document.querySelector('.ct-clock')?.textContent,
            invalid: document.querySelector('.ct-fault')?.textContent,
          };
        },
        { axes: values.slice(i, i + 360), period: minutes ? period : 0, device },
      );
      if (r.max > calls) {
        calls = r.max;
        peakAt = i / 3 + r.at;
      }
      drawn = Math.min(i + 360, values.length) / 3;
      if (i % 3600 === 0) samples.push({ drawn, heap: r.heap, calls, hud: r.hud });
      if (i % 14400 === 0)
        console.log(backend, drawn, Math.round((Date.now() - started) / 1000), r.hud);
      assert(!r.invalid && r.min > 0 && r.max <= 100, JSON.stringify([i / 3, r, errors.slice(-1)]));
    }
    const wallSeconds = (Date.now() - started) / 1000;
    assert(wallSeconds >= minutes * 60);
    assert.equal(drawn / hz, tape.seconds);
    const observed = stop ? await page.evaluate(() => window.finishLapObservation()) : undefined;
    if (observed) {
      assert.equal(
        await page.evaluate(() => window.zipSession!.sim.getSnapshot().tick),
        tape.ticks,
      );
      assert.equal(observed.ticks, tape.ticks);
      assert.equal(observed.poses, tape.poses);
      assert.equal(observed.errors, 0);
      assert.equal(observed.valid, tape.laps.length);
      assert.deepEqual(observed.times, tape.laps);
      assert.deepEqual(
        observed.sectors[tape.laps.indexOf(tape.expected.time)],
        tape.expected.splits,
      );
    }
    await page.screenshot({ path: join(folder, prefix + '-finish.png') });
    const best = await page.evaluate(
      (k) => JSON.parse(localStorage.getItem(k) ?? 'null'),
      tape.key,
    );
    assert(best, tape.key);
    assert.equal(best.time, tape.expected.time);
    assert.deepEqual(best, tape.expected);
    await page.waitForFunction(
      () => !!document.querySelector('.ct-ghost[aria-pressed=true]'),
      null,
      { polling: 30 },
    );
    const bytes = await page.evaluate(
      async (k) =>
        new Promise<number[]>((resolve, reject) => {
          const req = indexedDB.open('drive-lets-drive-replays');
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const db = req.result;
            const get = db.transaction('laps').objectStore('laps').get(k);
            get.onsuccess = () => {
              db.close();
              resolve(Array.from(get.result ?? []));
            };
            get.onerror = () => reject(get.error);
          };
        }),
      tape.key,
    );
    assert.equal(bytes.length, tape.ghost.byteLength);
    assert.deepEqual(Uint8Array.from(bytes), tape.ghost);
    assert.equal(await career(), before);
    assert.deepEqual(errors, []);
    const summary = {
      candidate: await proof?.(),
      backend,
      device,
      revision,
      chrome: browser.version(),
      id: tape.id,
      car: tape.car,
      laps: tape.laps,
      best: best.time,
      splits: best.splits,
      key: tape.key,
      observed,
      expectedPoses: observed ? tape.poses : undefined,
      ghostBytes: bytes.length,
      ghostSha256: createHash('sha256').update(tape.ghost).digest('hex'),
      lapSha256: createHash('sha256').update(JSON.stringify(best)).digest('hex'),
      inputHz,
      hz,
      frames: drawn,
      period,
      simulated: tape.seconds,
      wallSeconds,
      calls,
      peakAt,
      errors,
      samples,
    };
    writeFileSync(join(folder, prefix + '.json'), JSON.stringify(summary, null, 2));
    console.log(backend, 'matched', best.time, bytes.length, calls, wallSeconds);
  } finally {
    await browser.close();
  }
}
try {
  for (const hz of refresh ? [20, 30, 60, 120] : [inputHz]) {
    if (!args.includes('--gl')) await check(false, hz);
    if (!args.includes('--gpu')) await check(true, hz);
  }
} finally {
  await server.close();
}
