import { graphicsError } from './graphics-errors';
import { steady } from '../art/steady';
import { inspectDrs } from '../art/drs';
import { boarding } from '../art/boarding';
import { cameraControl } from '../art/fixed-camera';
import { record } from '../art/record';
import { useLicense, issued } from './licensed';
import { SAVE_KEY } from '../../src/progression-store';
import { VEHICLE_PRESET_ORDER, type VehicleId } from '../../src/shared/presets';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { build, preview } from 'vite';
import { compareCameras } from './camera-compare';
import { installClock } from './keyboard';
import { views } from './streets-observer';

const outDir = mkdtempSync(join(tmpdir(), 'redline-streets-'));
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/browser/streets';
mkdirSync(dir, { recursive: true });
const viewport = { width: 1280, height: 720 };
const requested = process.argv.slice(2);
const art = requested.includes('--art');
if (requested.includes('--depth')) assert(art && requested.includes('--shops'));
const lineup = requested.includes('--lineup');
const reflect = requested.includes('--reflections');
const submissions = requested.includes('--submissions');
if (submissions) assert(lineup && reflect);
if (lineup || reflect)
  assert(art && !requested.includes('--drs') && !requested.includes('--camera'));
const clocks = requested.includes('--clock-steps');
const probe = art && (clocks || requested.includes('--steady'));
const compare = requested.includes('--camera');

const checkDrs = requested.includes('--drs');
const dpr = requested.includes('--hidpi') ? 2 : 1;

// Hide only the 3D layer after recording the actual view. A uniform background
// lets us compare glyphs and minimap pixels without sampling the road below.
async function hudPixels(page: Page, base: string, scale: number) {
  const buffer = await page.evaluate(() => {
    const surface = document.querySelector<HTMLCanvasElement>('#canvas-root canvas')!;
    surface.style.visibility = 'hidden';
    return [surface.width, surface.height];
  });
  assert.deepEqual(buffer, [viewport.width * dpr * scale, viewport.height * dpr * scale]);
  // Chrome rounds the blurred shadow by up to one RGB unit between
  // identical captures. Check the live typography and shadow separately
  // before comparing the foreground pixel for pixel.
  const typography = await page.locator('.hud-speed').evaluate((el) => {
    const css = getComputedStyle(el);
    return [css.font, css.letterSpacing, css.lineHeight, css.textShadow, css.color];
  });
  await page.addStyleTag({
    content: `
    .hud-tacho { text-shadow: none !important; }
    .hud-speed { background: #0e1628 !important; }
    .hud-card, .hud-nav-banner, .hud-minimap {
      border-color: transparent !important;
      box-shadow: none !important;
      background: transparent !important;
      backdrop-filter: none !important;
    }
  `,
  });
  const pieces = [];
  for (const selector of ['.hud-speed', '.hud-nav-banner', '.hud-minimap canvas']) {
    const clip = await page.locator(selector).boundingBox();
    assert(clip && clip.width > 0 && clip.height > 0);
    const path = base + '-' + selector.split(' ')[0]!.slice(1) + '.png';
    pieces.push(await page.screenshot({ clip, path }));
  }
  return { typography, pieces };
}

async function captureView(
  browser: Browser,
  url: string,
  backend: string,
  view: (typeof views)[number],
  floor = false,
  car: VehicleId = 'ff_compact',
) {
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: dpr,
    reducedMotion: requested.includes('--reduced') ? 'reduce' : 'no-preference',
  });
  try {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' || graphicsError.test(msg.text())) errors.push(msg.text());
    });
    if (backend === 'WebGL2')
      await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
    await page.addInitScript(installClock, 1000 / 60);
    if (lineup) {
      const state = { ...issued, ownedVehicleIds: VEHICLE_PRESET_ORDER, activeVehicleId: car };
      await page.addInitScript(
        ({ key, json }) => {
          if (location.protocol.startsWith('http')) localStorage.setItem(key, json);
        },
        { key: SAVE_KEY, json: JSON.stringify(state) },
      );
    } else await useLicense(page);
    await page.goto(
      url +
        '?view=' +
        view.id +
        (art && requested.includes('--lights') ? '&lights' : '') +
        (art ? '&art&camera' : '') +
        (reflect ? '&reflections' : '') +
        (requested.includes('--shops') ? '&shops' : '') +
        (floor ? '&floor=1' : '') +
        (probe ? '&steady' : '') +
        (art && checkDrs && dpr === 1 ? '&coverage' : '') +
        (art && requested.includes('--mesh') ? '&mesh' : ''),
    );
    await page.locator('.title-drive').evaluate((button: HTMLButtonElement) => button.click());
    await page.locator('.hud-speed').waitFor({ state: 'attached' });
    await page.evaluate(() => document.fonts.ready);
    for (let i = 0; i < view.frame - 1; i += 15) {
      await page.evaluate(
        (n) => window.replayKeys(Array(n).fill('')),
        Math.min(view.frame - i - 1, 15),
      );
    }
    // Allow the regular DOM throttle to expire before the exact target tick.
    await page.waitForTimeout(100);
    await page.evaluate(() => window.replayKeys(['']));
    await page.waitForTimeout(160);
    // Long road names must yield to a single-line clock, including at 80% DRS.
    assert(
      await page.locator('.hud-street time').evaluate((clock) => {
        const range = document.createRange();
        range.selectNodeContents(clock);
        const rect = clock.getBoundingClientRect();
        return (
          range.getClientRects().length === 1 &&
          rect.right <= clock.parentElement!.getBoundingClientRect().right
        );
      }),
    );
    const result = await page.evaluate(() => window.readStreetView());
    const folder = checkDrs ? join(dir, 'drs-' + dpr) : lineup ? join(dir, car) : dir;
    mkdirSync(folder, { recursive: true });
    const base = join(folder, view.id + '-' + backend.toLowerCase() + (floor ? '-80' : ''));
    await page.screenshot({ path: base + '.png' });
    if (art && requested.includes('--lights')) {
      const report = await page.evaluate(() => window.artLights());
      assert(report.backend.includes(backend));
      assert(report.baseline.calls > 0 && report.baseline.calls <= 100, JSON.stringify(report));
      writeFileSync(base + '.lights.json', JSON.stringify(report));
    }
    const report = {
      view,
      seed: 20261219,
      vehicle: car,
      mode: 'Comfort',
      camera: 'default chase',
      viewport,
      dpr,
      chrome: browser.version(),
      result,
      errors,
    };
    if (art)
      await record(page, base, 'src/data/generated/philly-pack.json', {
        view,
        seed: report.seed,
        traffic: result.traffic,
        phase: result.phase,
        backend: result.backend,
        scale: result.scale,
      });
    if (requested.includes('--shops')) {
      const shops = await page.evaluate(() => window.shopVisibility());
      writeFileSync(base + '.shops.json', JSON.stringify(shops, null, 2) + '\n');
      console.log(view.id, shops.visible.length, shops.profile, shops.coverage);
      if (requested.includes('--depth')) {
        const depth = await page.evaluate(
          (sweep) => window.streetDepth(sweep),
          view.id === 'broad',
        );
        writeFileSync(base + '.depth.json', JSON.stringify(depth) + '\n');
        console.log(
          'surface depth',
          view.id,
          depth.rows.length,
          depth.rows.map((r) => r.wrong).join(' '),
        );
      }
    }
    writeFileSync(base + '.json', JSON.stringify(report, null, 2) + '\n');
    console.log(view.id, result.backend, result.tick, result.calls, result.peakCalls);
    assert.deepEqual(errors, []);
    assert.equal(result.frame, view.frame);
    assert.equal(result.stage, view.stage);
    assert(result.backend.includes(backend));
    assert.equal(result.scale, floor ? 0.8 : 1);
    assert.equal(result.impacts, 0);
    assert(result.calls > 0 && result.peakCalls <= 100);
    if (lineup)
      assert.equal(
        await page.evaluate(async () => (await window.artTrace()).vehicle.presetId),
        car,
      );
    if (car === 'ff_compact')
      assert(
        Math.hypot(result.x - view.x, result.z - view.z) < 0.01,
        JSON.stringify([view.id, result.x, result.z]),
      );
    if (requested.includes('--boarding') && view.id === 'old-city') {
      assert(art && requested.includes('--lights') && !checkDrs);
      await boarding(page, base);
      assert.deepEqual(errors, []);
    }
    if (art && checkDrs && dpr === 1) {
      await inspectDrs(page, base, result.scale, false);
      assert.deepEqual(errors, []);
    }
    if (reflect) {
      const response = await page.evaluate(() => window.artReflections());
      writeFileSync(base + '.reflections.json', JSON.stringify(response));
      if (submissions) {
        const cost = await page.evaluate(() => window.artStreetCost());
        assert.deepEqual(cost.restored, cost.full);
        assert.deepEqual(cost.full, { calls: result.calls, triangles: result.triangles });
        writeFileSync(base + '.cost.json', JSON.stringify(cost));
      }
      assert.deepEqual(errors, []);
    }
    if (probe) await steady(page, base, clocks);
    return checkDrs ? await hudPixels(page, base, result.scale) : undefined;
  } finally {
    await page.close();
  }
}

async function capture(url: string) {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    if (compare && requested.includes('--pins')) {
      await compareCameras(browser, url, join(dir, 'camera'), 'WebGPU');
      return await compareCameras(browser, url, join(dir, 'camera-webgl2'), 'WebGL2');
    }
    if (compare) return await compareCameras(browser, url, join(dir, 'camera'));
    for (const backend of ['WebGPU', 'WebGL2']) {
      if (requested.includes('--primary') && backend !== 'WebGPU') continue;
      for (const view of views) {
        if (requested.some((arg) => !arg.startsWith('--')) && !requested.includes(view.id))
          continue;
        if (lineup) {
          for (const car of VEHICLE_PRESET_ORDER)
            await captureView(browser, url, backend, view, false, car);
          continue;
        }
        const native = await captureView(browser, url, backend, view);
        if (!checkDrs) continue;
        const reduced = await captureView(browser, url, backend, view, true);
        assert(native && reduced);
        assert.deepEqual(reduced.typography, native.typography);
        for (const [index, image] of reduced.pieces.entries())
          assert(
            image.equals(native.pieces[index]!),
            view.id + ' HUD region ' + index + ' changed under DRS',
          );
      }
    }
  } finally {
    await browser.close();
  }
}

try {
  await build({
    build: { outDir },
    plugins: [
      cameraControl(),
      {
        name: 'redline-reference-views',
        enforce: 'pre',
        resolveId(id, importer) {
          if (compare && id === './chase-profile' && importer?.endsWith('/camera-rig.ts'))
            return resolve('dev/browser/camera-profile.ts');
        },
        transformIndexHtml: {
          order: 'pre',
          handler: () => [
            {
              tag: 'script',
              attrs: { type: 'module', src: '/dev/browser/streets-observer.ts' },
              injectTo: 'head',
            },
          ],
        },
      },
    ],
  });
  const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
  try {
    const url = server.resolvedUrls?.local[0];
    assert(url);
    await capture(url);
  } finally {
    await server.close();
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
