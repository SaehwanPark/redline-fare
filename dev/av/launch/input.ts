import { build, preview, type Plugin } from 'vite';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { join, resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { useLicense } from '../../browser/licensed';
import { installClock } from '../../browser/keyboard';
import { SETTINGS_KEY } from '../../../src/settings-store';
import { VIEW_KEY } from '../../../src/view-store';
import { hash } from '../../mountain/site';

interface Sample {
  tick: number;
  active: boolean;
  mode: string;
  rear: boolean;
  eye: number[];
  fov: number;
  backend: string;
  body: boolean;
}
declare global {
  interface Window {
    cabinReady: () => boolean;
    shots: Sample[];
    controls: number[][];
    advanceStart: (key: string, n: number) => void;
  }
}
const inspect: Plugin = {
  name: 'measure-launch',
  enforce: 'pre',
  transform(s, id) {
    if (id.endsWith('/src/renderer/renderer-controller.ts')) {
      const call = 'this.renderer.render(this.built.scene, this.cameraRig.camera);';
      assert(s.includes(call));
      return s.replace(
        call,
        call +
          `
        window.cabinReady=()=>!!this.view.cabin;
        if(driver)window.shots.push({tick:snapshot.tick,active:this.launch.active,mode:this.view.mode,
          fov:this.cameraRig.camera.fov,eye:this.cameraRig.camera.position.toArray(),body:veh.root.visible,
          rear:this.view.rear,backend:this.renderer.backendName});
      `,
      );
    }
    if (id.endsWith('/src/center-session.ts'))
      return s.replace(
        '    hooks.step(raw);',
        `
      hooks.step(raw);
      const v=sim.getSnapshot();
      window.controls.push([v.tick,v.position.x,v.position.y,v.position.z,v.speedKmh,v.gear,v.engineRpm,
        raw.throttle,raw.brake,raw.steer,Number(renderer.launch.active)]);
    `,
      );
  },
};
const to = resolve(process.env.DRIVE_VIEWS_DIR ?? 'artifacts/av/65b', 'input');
mkdirSync(to, { recursive: true });
const outDir = join(to, 'site');
await build({ logLevel: 'error', build: { outDir }, plugins: [inspect] });
const site = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
const url = site.resolvedUrls!.local[0]!;
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const gl of [false, true]) {
    const folder = join(to, gl ? 'fallback' : 'default');
    mkdirSync(folder, { recursive: true });
    const tests = ['input', 'reduced', 'start', 'os', 'old', 'city', 'auto'] as const;
    const refs: Record<string, number[][]> = {};
    for (const which of tests) {
      const page = await browser.newPage({
        viewport: { width: 800, height: 500 },
        reducedMotion: which === 'os' ? 'reduce' : 'no-preference',
      });
      page.setDefaultTimeout(32000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await useLicense(page);
      await page.addInitScript(installClock, 1000 / 60);
      await page.addInitScript(
        ({ settings, view, which, gl }) => {
          if (gl) Object.defineProperty(navigator, 'gpu', { value: undefined });
          localStorage.setItem(
            settings,
            JSON.stringify({ language: gl ? 'en' : 'ko', muted: true, mix: { radio: 0 } }),
          );
          if (which === 'old')
            localStorage.setItem(view, JSON.stringify({ mode: 'cockpit', fov: 71 }));
          window.controls = [];
          window.shots = [];
          let now = 100000;
          performance.now = () => now;
          window.advanceStart = (key, n) => {
            for (let i = 0; i < n; i++) {
              now += 1000 / 60;
              window.replayKeys([key]);
            }
          };
        },
        { settings: SETTINGS_KEY, view: VIEW_KEY, which, gl },
      );
      const step = (key = '', n = 1) =>
        page.evaluate(
          ([k, count]) => {
            window.advanceStart(k, count);
            return window.shots.at(-1)!;
          },
          [key, n] as const,
        );
      const photos: Record<string, string> = {};
      const capture = async (label: string) => {
        const file = which + '-' + label + '.jpg';
        photos[file] = hash(await page.screenshot({ path: join(folder, file), quality: 94 }));
      };
      try {
        await page.goto(url + '?seed=71');
        await page.locator('.title-city').waitFor();
        await page.evaluate(() => window.replayKeys([''], 0));
        if (which === 'reduced') {
          await page.locator('.title-links button:first-child').click();
          await page.locator('.settings-tabs button').nth(1).click();
          const box = page.locator('input[name=reduce-motion]');
          const saved = () =>
            page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), VIEW_KEY);
          assert(!(await box.isChecked()));
          await box.check();
          assert((await saved()).reduceMotion);
          await page.locator('.reset-settings').click();
          assert(!(await box.isChecked()));
          assert.deepEqual(await saved(), { mode: 'chase', fov: 64 });
          await box.check();
          await capture('settings');
          await page.locator('.settings-menu footer button:last-child').click();
          await page.reload();
          await page.locator('.title-city').waitFor();
          await page.evaluate(() => window.replayKeys([''], 0));
          assert((await saved()).reduceMotion);
        }
        if (which === 'city') {
          await page.locator('.title-city').click();
          await page.locator('.title-drive').click();
          await page.locator('.hud-call-card').waitFor();
        } else {
          await page.locator('.title-center').click();
          await page.locator('.dc-panel .dc-main').click();
          await page.locator('.dc-speed').waitFor({ state: 'attached' });
        }
        await page.evaluate(() => window.replayKeys([''], 0));
        if (which === 'old')
          await page.waitForFunction(() => window.cabinReady?.(), undefined, { polling: 50 });
        const first = await page.evaluate(() => window.shots.at(-1)!);
        assert.equal(first.backend, gl ? 'WebGPU→WebGL2' : 'WebGPU');
        console.log(gl, which, first.tick, first.active, first.fov);
        const intro =
          which === 'auto' || which === 'start' || which === 'input' || which === 'city';
        assert.equal(first.active, intro);
        if (which === 'old') {
          const cabin = await step();
          assert(!cabin.body && cabin.fov === 71);
        } else if (!intro) assert.equal(first.fov, 64);
        if (which === 'start' || which === 'city') {
          await capture('launch');
          assert((await step('', 12)).active);
          await capture('turn');
          if (which === 'start') {
            const rear = await step('Z');
            assert(rear.rear && !rear.active && rear.fov === 62);
            await capture('rear');
            assert(!(await step()).rear);
            assert.equal((await step('V')).mode, 'hood');
            await capture('hood');
            await step();
            assert.equal((await step('V')).mode, 'cockpit');
            await page.waitForFunction(() => window.cabinReady?.(), undefined, { polling: 50 });
            const cabin = await step();
            assert(!cabin.body);
            await capture('cabin');
            const back = await step('V');
            assert(back.body && back.mode === 'chase' && !back.active);
            await step();
            const again = await step('R');
            assert(!again.active);
            await capture('restart');
          } else {
            const drive = await step('W');
            assert(!drive.active);
            await capture('drive');
          }
        } else if (which === 'auto') {
          assert((await step('', 40)).active);
          assert(!(await step('', 16)).active);
          assert.equal((await step()).fov, 57);
          await capture('settled');
        } else if (which !== 'old') {
          const start = await step('W');
          assert(!start.active);
          await step('W', 31);
          await capture('drive');
        }
        const tape = await page.evaluate(
          (key) => ({
            rows: window.controls,
            shots: window.shots,
            view: localStorage.getItem(key),
          }),
          VIEW_KEY,
        );
        if (which === 'input' || which === 'reduced' || which === 'os') {
          assert(
            tape.rows.length > 60 &&
              tape.rows[0]![0] === 1 &&
              tape.rows[0]![7]! > 0 &&
              !tape.rows[0]![10],
            JSON.stringify(tape.rows.slice(0, 2)),
          );
          refs[which] = tape.rows;
        }
        assert.deepEqual(errors, []);
        writeFileSync(
          join(folder, which + '.json.gz'),
          gzipSync(JSON.stringify({ ...tape, photos })),
        );
      } catch (e) {
        await capture('fault');
        console.error(errors);
        throw e;
      } finally {
        await page.close();
      }
    }
    assert.deepEqual(refs.input, refs.reduced);
    assert.deepEqual(refs.input, refs.os);
  }
} finally {
  await browser.close();
  await site.close();
}
