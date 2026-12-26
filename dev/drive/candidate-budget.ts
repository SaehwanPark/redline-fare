import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { SETTINGS_KEY } from '../../src/settings-store';
import type { CircuitDriver } from '../../src/core/competition/driver';
import { uncachedNavigations } from '../art/served';
import { installDrawCounter } from '../browser/draw-calls';
import { installPad } from '../circuit/gamepad';
import { observeContest } from '../duel/watch';
import { build, folder, verifiedSite, viewport } from '../mountain/site';
import { chooseGrid, mixedField } from './mixed-fields';
import { choosePass } from './candidate-round';

// No replacement clock or stepped simulation here. Drive only the standard
// gamepad, once per browser frame. Keep the full series including long frames.
async function drive({
  race,
  seconds,
  cockpit,
}: {
  race: boolean;
  seconds: number;
  cockpit: boolean;
}) {
  const g = race ? window.duelRace : window.duelBattle;
  const { renderer, sim } = window.zipSession!;
  const revision = sim.getPoseRevision();
  const { field } = g;
  const entry = field.entries[0]!,
    car = field.cars[0]!;
  const Pilot = car.driver.constructor as typeof CircuitDriver;
  const pilot = new Pilot(field.track, 71, entry.pace, entry.style, car.spec);
  pilot.reset(!race);
  const pad = navigator.getGamepads()[0]!;
  const axes = pad.axes as number[],
    throttle = pad.buttons[7] as { value: number; pressed: boolean },
    brake = pad.buttons[6] as { value: number; pressed: boolean };
  const counters = window.drawCount;
  const samples = new Float64Array(3 * seconds * 500),
    extras = new Float64Array(4 * seconds * 500);
  let n = 0,
    first = -1,
    begin = -1,
    last = -1,
    moved = 0,
    warm = -1,
    position = 0;
  const deadline = performance.now() + (seconds + 20) * 1000;
  const stats = renderer.stats;
  const gpu = stats.backendName === 'WebGPU';
  await new Promise<void>((resolve, reject) => {
    const ticker = {
      frame(now: number) {
        try {
          const live = 'judge' in g ? g.judge.started : g.countdown === 0;
          if (
            now > deadline ||
            g.results ||
            g.over ||
            sim.getPoseRevision() !== revision ||
            g.progress.some((p) => p.fault)
          )
            throw Error('Interrupted at ' + g.ticks);
          if (live && warm < 0) warm = g.ticks;
          if (live && g.ticks - warm >= 360 && first < 0) {
            first = last = now;
            begin = g.ticks;
            position = g.progress[0]!.distance;
          } else if (first >= 0) {
            const native = gpu ? counters.webgpu : counters.webgl2;
            const voices = window.duelEngine.getActiveVoiceCount();
            if (
              native <= 0 ||
              (gpu ? counters.webgl2 : counters.webgpu) !== 0 ||
              n * 3 >= samples.length ||
              voices <= 0 ||
              voices > 16 ||
              !!renderer.view.cabin?.group.visible !== cockpit
            )
              throw Error('Unexpected renderer, camera or sound at ' + g.ticks);
            samples[n * 3] = now - last;
            samples[n * 3 + 1] = g.ticks;
            samples[n * 3 + 2] = Math.max(native, stats.drawCalls);
            extras[n * 4] = native;
            extras[n * 4 + 1] = stats.drawCalls;
            extras[n * 4 + 2] = stats.drsScale;
            extras[n * 4 + 3] = voices;
            n++;
            last = now;
            if (now - first >= seconds * 1000 && g.ticks - begin >= seconds * 120) {
              moved = g.progress[0]!.distance - position;
              resolve();
              return;
            }
          }
          counters.webgpu = counters.webgl2 = 0;
          const u = live ? pilot.drive(field.cars, 0) : null;
          axes[0] = u?.steer ? -Math.sign(u.steer) * (0.12 + 0.88 * Math.abs(u.steer)) : 0;
          throttle.value = u?.throttle ?? 1;
          brake.value = u?.brake ?? 0;
          throttle.pressed = throttle.value > 0;
          brake.pressed = brake.value > 0;
          requestAnimationFrame(ticker.frame);
        } catch (e) {
          reject(e);
        }
      },
    };
    requestAnimationFrame(ticker.frame);
  });
  return {
    backend: stats.backendName,
    begin,
    ticks: g.ticks - begin,
    elapsed: last - first,
    frames: n,
    moved,
    samples: Array.from(samples.subarray(0, 3 * n)),
    extras: Array.from(extras.subarray(0, 4 * n)),
    view: renderer.view.mode,
    roster: field.cars.map(({ spec }) => spec.track?.model ?? spec.mountain?.id ?? spec.id),
    viewport: [innerWidth, innerHeight, devicePixelRatio],
    stage: renderer.circuitTime,
  };
}

const args = process.argv.slice(2);
const seconds = args.includes('--quick') ? 5 : 60;
const cockpit = !args.includes('--chase');
// South and downhill had the highest chase-camera peaks in 57C.
const routes = cockpit
  ? ['mix-gp-8', 'mix-north-8', 'mix-south-8', 'duel-down', 'duel-up']
  : ['mix-south-8', 'duel-down'];
const allowed = new Set(['--quick', '--gl', '--gpu', '--chase', ...routes]);
for (const arg of args) assert(allowed.has(arg), 'Unknown route or flag ' + arg);
assert(!(args.includes('--gl') && args.includes('--gpu')), 'Omit both flags to test both backends');
const { manifest, serve } = verifiedSite();
const dir = join(folder, seconds === 5 ? 'preview' : '', cockpit ? 'timing' : 'chase');
mkdirSync(dir, { recursive: true });
const server = await serve();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const gl of [false, true]) {
    if (args.includes(gl ? '--gpu' : '--gl')) continue;
    for (const route of routes) {
      if (args.some((a) => !a.startsWith('--')) && !args.includes(route)) continue;
      const race = route.startsWith('mix-');
      const name = route + '-' + (gl ? 'gl' : 'gpu') + '-' + seconds;
      console.log('start', name);
      const errors: string[] = [];
      const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
      page.on('pageerror', (e) => errors.push(e.message));
      const proof = await uncachedNavigations(page, server.url);
      assert(proof);
      const detach = await observeContest(page, server.url, build);
      await installPad(page);
      await page.addInitScript(installDrawCounter, gl);
      await page.addInitScript(
        ({ key, en }) =>
          localStorage.setItem(
            key,
            JSON.stringify({
              language: en ? 'en' : 'ko',
              muted: false,
              graphics: 'adaptive',
              waitForFinish: en,
            }),
          ),
        { key: SETTINGS_KEY, en: gl },
      );
      await page.goto(server.url + '?seed=71');
      await page.locator(race ? '.title-track' : '.title-pass').click();
      if (race) await chooseGrid(page, route);
      else {
        await choosePass(page, route === 'duel-up');
        if (!cockpit) await page.locator('.mp-opponent').selectOption('r32');
      }
      await page.locator('.map-switch input').check();
      await page.locator('.guide-mode').selectOption('detail');
      await page.locator('select:has(option[value=late_night])').selectOption('late_night');
      await page.locator(race ? '.ct-go' : '.mp-go').click();
      await page.locator(race ? '.ct-race-clock' : '.ct-duel-clock').waitFor();
      await page.locator('.route-map').waitFor();
      if (cockpit) {
        await page.keyboard.press('v');
        await page.keyboard.press('v');
      } else if (!race) {
        // The pass waits for a gesture to enable sound. In the cockpit
        // run the camera keys above already supply that gesture.
        await page.keyboard.press('w');
      }
      await page.locator('.meter-digits').waitFor();
      await page.waitForFunction(
        (expected) =>
          window.zipSession?.renderer.view.mode === (expected ? 'cockpit' : 'chase') &&
          !!window.zipSession.renderer.view.cabin?.group.visible === expected &&
          window.duelEngine.getActiveVoiceCount() > 0,
        cockpit,
      );
      await detach();
      const { samples, extras, ...meta } = await page.evaluate(drive, { race, seconds, cockpit });
      const intervals = samples.filter((_, i) => i % 3 === 0).sort((a, b) => a - b);
      const at = (q: number) => +intervals[Math.ceil(intervals.length * q) - 1]!.toFixed(3);
      const peak = Math.max(...samples.filter((_, i) => i % 3 === 2));
      const summary = { route, ...meta, p95: at(0.95), p99: at(0.99), max: at(1), peak };
      await page.screenshot({ path: join(dir, name + '.jpg'), quality: 90 });
      const receipt = await proof();
      const data = { version: browser.version(), summary, samples, extras, receipt, errors };
      writeFileSync(join(dir, name + '.json.gz'), gzipSync(JSON.stringify(data)));
      console.log(
        name,
        meta.frames,
        meta.elapsed,
        meta.ticks,
        meta.moved,
        summary.p95,
        summary.p99,
        peak,
      );
      await page.close();
      assert.equal(receipt.zip, manifest.zip);
      assert.equal(meta.backend, gl ? 'WebGPU→WebGL2' : 'WebGPU');
      assert.deepEqual(meta.viewport, [1440, 900, 1]);
      assert.equal(meta.view, cockpit ? 'cockpit' : 'chase');
      assert.equal(meta.stage, 'late_night');
      assert.deepEqual(
        meta.roster,
        race ? mixedField(route).roster : ['evo', cockpit ? 'ff_compact' : 'r32'],
      );
      assert(meta.moved > seconds * 8);
      assert.deepEqual(errors, []);
      assert(peak > 0 && peak <= 100 && summary.p95 <= 17 && summary.p99 <= 33.4);
    }
  }
} finally {
  await browser.close();
  await server.close();
}
