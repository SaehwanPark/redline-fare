import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import { compareCameras } from './camera-compare';
import { installClock } from './keyboard';
import { views } from './streets-observer';

const outDir = mkdtempSync(join(tmpdir(), 'philly-streets-'));
const dir = process.env.PHILLY_VIEWS_DIR ?? 'artifacts/browser/streets';
mkdirSync(dir, { recursive: true });
const viewport = { width: 1280, height: 720 };
const requested = process.argv.slice(2);
const compare = requested.includes('--camera');

async function capture(url: string) {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    if (compare) return await compareCameras(browser, url, join(dir, 'camera'));
    for (const backend of ['WebGPU', 'WebGL2']) {
      if (requested.includes('--primary') && backend !== 'WebGPU') continue;
      for (const view of views) {
        if (requested.some((arg) => !arg.startsWith('--')) && !requested.includes(view.id))
          continue;
        const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
        const errors: string[] = [];
        page.on('pageerror', (err) => errors.push(err.message));
        page.on('console', (msg) => {
          if (msg.type() === 'error' || /validation error|shader error/i.test(msg.text()))
            errors.push(msg.text());
        });
        if (backend === 'WebGL2')
          await page.addInitScript(() =>
            Object.defineProperty(navigator, 'gpu', { value: undefined }),
          );
        await page.addInitScript(installClock, 1000 / 60);
        await page.goto(url + '?view=' + view.id);
        await page.locator('.hud-speed').waitFor({ state: 'attached' });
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
        const result = await page.evaluate(() => window.readStreetView());
        const base = join(dir, view.id + '-' + backend.toLowerCase());
        await page.screenshot({ path: base + '.png' });
        const report = {
          view,
          seed: 20261219,
          vehicle: 'ff_compact',
          mode: 'Comfort',
          camera: 'default chase',
          viewport,
          dpr: 1,
          chrome: browser.version(),
          result,
          errors,
        };
        writeFileSync(base + '.json', JSON.stringify(report, null, 2) + '\n');
        console.log(view.id, result.backend, result.tick, result.calls, result.peakCalls);
        assert.deepEqual(errors, []);
        assert.equal(result.frame, view.frame);
        assert.equal(result.stage, view.stage);
        assert(result.backend.includes(backend));
        assert.equal(result.scale, 1);
        assert.equal(result.impacts, 0);
        assert(result.calls > 0 && result.peakCalls <= 100);
        assert(Math.hypot(result.x - view.x, result.z - view.z) < 0.01, JSON.stringify(report));
        await page.close();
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
      {
        name: 'philly-reference-views',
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
