import assert from 'node:assert/strict';
import { build, preview, type Plugin } from 'vite';
import { chromium, type Page } from 'playwright';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SETTINGS_KEY } from '../../src/settings-store';
import type { SessionHooks } from '../../src/center-session';
import type { Race } from '../../src/core/competition/race';
import type { Battle } from '../../src/core/competition/battle';
import { installDrawCounter } from '../browser/draw-calls';

declare global {
  interface Window {
    driveReading?: {
      speedKmh: number;
      gear: number;
      engineRpm: number;
      maxRpm: number;
      track?: unknown;
    };
    driveCity?: { time(stage: string): void };
    driveHooks: SessionHooks;
    driveStep: SessionHooks['step'];
    driveBattle: Battle;
    driveRace: Race;
    driveMask: () => string;
  }
}

// Build a separate local test site. Freeze physics between samples, while
// keeping Chrome rendering the same live scene, camera and DOM overlays.
const probe: Plugin = {
  name: 'drive-samples',
  enforce: 'pre',
  transform(src, id) {
    if (id.endsWith('/src/main.ts'))
      return (
        "import {mask} from '../dev/drive/mask';\n" +
        src.replace(
          '      const perf = renderer.renderFrame(',
          `
      if (window.driveHooks?.renderer!==renderer) {
        window.driveHooks={sim,renderer,draw:()=>refreshHud(true)};
        window.driveMask=()=>mask(renderer);
      }
      if(!title&&!window.driveCity)window.driveCity={time:stage=>citySim.setTimeOfDay(stage)};
      const perf = renderer.renderFrame(`,
        )
      );
    if (id.endsWith('/src/center-session.ts')) {
      return (
        "import {mask} from '../dev/drive/mask';\n" +
        src.replace(
          'const { sim, renderer } = hooks;',
          `
      const {sim,renderer}=hooks;
      window.driveHooks=hooks;
      window.driveStep=hooks.step;
      hooks.step=()=>{};
      window.driveMask=()=>mask(renderer);`,
        )
      );
    }
    if (id.endsWith('/src/core/competition/race.ts'))
      return src.replace('this.place();', 'this.place(); window.driveRace=this;');
    if (id.endsWith('/src/core/competition/battle.ts'))
      return src.replace('this.begin();', 'this.begin(); window.driveBattle=this;');
  },
};
export async function lab(extra: Plugin[] = []) {
  mkdirSync('artifacts/drive', { recursive: true });
  const outDir = mkdtempSync(resolve('artifacts/drive/site-'));
  await build({ logLevel: 'error', build: { outDir }, plugins: [probe, ...extra] });
  const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 4198 } });
  const url = server.resolvedUrls!.local[0]!;
  const browser = await chromium.launch({ channel: 'chrome' });
  console.log('Chrome', browser.version());
  const errors: string[] = [];
  async function open(
    gl: boolean,
    en: boolean,
    width = 800,
    settings: Record<string, unknown> = {},
  ) {
    const page = await browser.newPage({
      viewport: { width, height: width === 800 ? 500 : width === 1440 ? 900 : 1080 },
    });
    page.setDefaultTimeout(25000);
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    await page.addInitScript(installDrawCounter, gl);
    await page.addInitScript(
      ({ key, en, settings }) =>
        localStorage.getItem(key) ??
        localStorage.setItem(
          key,
          JSON.stringify({ language: en ? 'en' : 'ko', muted: true, ...settings }),
        ),
      { key: SETTINGS_KEY, en, settings },
    );
    await page.goto(url);
    await page.locator('.title-pass').waitFor();
    return page;
  }
  return {
    open,
    async close() {
      await browser.close();
      await server.close();
      rmSync(outDir, { recursive: true, force: true });
      assert.deepEqual(errors, []);
    },
  };
}
export async function capture(page: Page, folder: string, name: string, selectors: string[]) {
  const dir = resolve('artifacts/drive', folder);
  mkdirSync(dir, { recursive: true });
  await page.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
  const data = await page.evaluate((selectors) => {
    const { renderer, sim } = window.driveHooks;
    const boxes = selectors.map((query) => {
      const el = document.querySelector<HTMLElement>(query);
      if (!el) return null;
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return { query, left, top, right, bottom, text: el.innerText };
    });
    return {
      width: innerWidth,
      height: innerHeight,
      boxes,
      backend: renderer.stats.backendName,
      hood: renderer.hoodView,
      view: renderer.view.mode,
      tick: sim.getSnapshot().tick,
      calls: renderer.stats.drawCalls,
    };
  }, selectors);
  writeFileSync(dir + '/' + name + '.json', JSON.stringify(data));
  await page.screenshot({ path: dir + '/' + name + '.jpg', quality: 91 });
  const mask = await page.evaluate(() => window.driveMask());
  writeFileSync(dir + '/' + name + '-mask.png', Buffer.from(mask.split(',')[1]!, 'base64'));
  for (const box of data.boxes)
    if (box)
      assert(
        box.left >= -1 &&
          box.top >= -1 &&
          box.right <= data.width + 1 &&
          box.bottom <= data.height + 1,
        JSON.stringify(box),
      );
  return data;
}
