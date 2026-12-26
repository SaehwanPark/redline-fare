import { clickDrive } from '../browser/start-shift';
import { graphicsError } from '../browser/graphics-errors';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium, type Page } from 'playwright';
import { preview } from 'vite';
import { SAVE_KEY } from '../../src/progression-store';
import { VEHICLE_PRESETS } from '../../src/shared/presets';
import { installClock } from '../browser/keyboard';
import { issued } from '../browser/licensed';
import { servedFiles } from './served';
import { zipSite } from './zip-site';
import { parkedSigns } from './parked-signs';
import { wheelView } from './tyre-view';
import { streetVisibility } from './street-submissions';

const [folder, ...args] = process.argv.slice(2);
const isolate = args.includes('--isolate');
const noPool = args.includes('--no-pool');
assert(!(isolate && noPool));
const selection = args.filter((arg) => arg !== '--isolate' && arg !== '--no-pool');
assert(folder, 'Pass a verified site directory');
const { site, manifest, observe } = zipSite(resolve(folder));
const out = join(folder, isolate ? 'parked-isolated' : noPool ? 'parked-no-pool' : 'parked');
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const cars = Object.values(VEHICLE_PRESETS).map((p) => p.id);
const server = await preview({ build: { outDir: site }, preview: { host: '127.0.0.1', port: 0 } });
const url = server.resolvedUrls!.local[0]!;

function roadLight(visible: boolean) {
  const pool = window.zipRenderer!['cityOverlays']!['nearby'][11]!.mesh;
  if (pool.visible === visible) throw Error('Unexpected road lighting');
  pool.visible = visible;
}

async function sideViews(page: Page) {
  if (noPool) {
    await page.evaluate(roadLight, false);
    try {
      return await page.evaluate(wheelView);
    } finally {
      await page.evaluate(roadLight, true);
    }
  }
  if (!isolate) return page.evaluate(wheelView);
  const flags = await page.evaluate(streetVisibility, null);
  try {
    return await page.evaluate(wheelView);
  } finally {
    const hidden = await page.evaluate(streetVisibility, flags);
    assert.equal(hidden.length, 17);
    assert(hidden.every((v) => !v));
  }
}

async function check(page: Page, car: (typeof cars)[number], fallback: boolean) {
  const key = car + '-' + (fallback ? 'webgl2' : 'webgpu');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
  });
  const collect = servedFiles(page, url, manifest);
  const save = { ...issued, ownedVehicleIds: cars, activeVehicleId: car };
  await page.addInitScript(
    ({ key, save, fallback }) => {
      if (location.protocol === 'http:') localStorage.setItem(key, JSON.stringify(save));
      if (fallback) Object.defineProperty(navigator, 'gpu', { value: undefined });
      window.zipStart = (city) => {
        window.stanceCity = city;
      };
    },
    { key: SAVE_KEY, save, fallback },
  );
  await page.addInitScript(installClock, 1000 / 60);
  const stop = await observe(page, url, true);
  await page.goto(url);
  await page.locator('.title-city,.title-drive').waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => window.replayKeys(['']));
  assert(await page.evaluate(() => !!window.zipRenderer && !!window.stanceCity), 'Lost car probe');
  await stop();
  const frames = [];
  for (const view of ['title', 'drive']) {
    if (view === 'drive') {
      await clickDrive(page);
      await page.locator('.hud-speed').waitFor({ state: 'attached' });
      for (let i = 0; i < 4; i++) await page.evaluate(() => window.replayKeys(Array(16).fill('')));
    }
    await page.waitForTimeout(120);
    const base = join(out, key + '-' + view);
    const image = hash(await page.screenshot({ path: base + '.png' }));
    const { sides, ...info } = await sideViews(page);
    assert.equal(info.physics.car, car);
    assert.equal(info.render.backend.endsWith('WebGL2'), fallback);
    assert(info.render.calls > 0 && info.render.calls <= 100);
    assert.equal(info.render.scale, 1);
    assert.equal(info.physics.tick === 0, view === 'title');
    const layers = sides.map(({ png, ...layer }) => {
      const data = Buffer.from(png, 'base64');
      writeFileSync(base + '-' + layer.sign + '.png', data);
      return { ...layer, sha: hash(data) };
    });
    console.log(
      key,
      view,
      info.physics.tick,
      info.render.calls,
      info.positions.map((p) => (p.lowest * 1000).toFixed(2)).join('/'),
      layers.map((s) => s.changes.length).join('/'),
    );
    frames.push({ view, image, ...info, sides: layers });
    if (isolate && view === 'title' && car === 'awd_hatch' && process.env.REDLINE_PARKED_SIGNS)
      await parkedSigns(page, base);
  }
  const responses = await collect();
  assert.deepEqual(errors, []);
  const { revision, zip, version } = manifest;
  const result = {
    key,
    chrome: page.context().browser()!.version(),
    seed: 20261219,
    version,
    revision,
    zip,
    responses,
    frames,
  };
  writeFileSync(join(out, key + '.json.gz'), gzipSync(JSON.stringify(result)));
}
try {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    mkdirSync(out, { recursive: true });
    const subset = selection.length ? cars.filter((c) => selection.includes(c)) : cars;
    assert.equal(subset.length, selection.length || 8);
    for (const fallback of [false, true])
      for (const car of subset) {
        const page = await browser.newPage({
          viewport: { width: 1280, height: 720 },
          deviceScaleFactor: 1,
          reducedMotion: 'reduce',
        });
        try {
          await check(page, car, fallback);
        } finally {
          await page.close();
        }
      }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
