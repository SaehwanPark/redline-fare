import { graphicsError } from '../browser/graphics-errors';
import { zipSite } from './zip-site';
import { servedFiles } from './served';
import { chromium, type Page } from 'playwright';
import { preview } from 'vite';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { installClock } from '../browser/keyboard';
import { useLicense } from '../browser/licensed';
import { courses } from '../../src/shared/circuit/setup';
import { changedPixels, isolateLayers } from './zip-layers';
import { reference139 } from './reference-139';
import { installReplay, holdCircuit } from './zip-driver';

const [folder, ...options] = process.argv.slice(2);
assert(folder, 'Pass the evidence directory with a verified site and input traces');
const dir = resolve(folder);
const { site, entry, manifest, observe } = zipSite(dir);
// Compare the candidate directly to archived 1.39.0 inputs. Keep the two
// identities separate and leave all measured baseline files untouched.
const baseline = process.env.REDLINE_REFERENCE;
const referenceDir = baseline ? resolve(baseline) : dir;
const published = baseline === '1.39.0' ? reference139() : undefined;
const origin = published?.manifest ?? (baseline ? zipSite(referenceDir).manifest : manifest);
if (baseline) {
  assert.notEqual(referenceDir, dir);
  assert.equal(origin.revision, '298b6f05abce9515a2ca8025327fde7881c6d733');
  assert.equal(origin.zip, '784954ef387bd531e82b9e02f59ba2ce86d2b0a565575234f6eba64dbd515ec1');
}
const filter = options.filter((k) => !k.startsWith('--'));
const software = options.includes('--canvas-control');
const output = software ? 'canvas-control' : 'production';
const layers = options.includes('--layers');
assert(!(layers && options.includes('--repeat')));
const out = join(
  dir,
  output + (layers ? '-layers' : options.includes('--repeat') ? '-repeat' : '-views'),
);
for (const name of options)
  if (name.startsWith('--'))
    assert(['--repeat', '--canvas-control', '--layers'].includes(name), 'Invalid argument ' + name);
const read = (key: string) => JSON.parse(readFileSync(join(referenceDir, key + '.json'), 'utf8'));
const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex');
if (layers || software) assert.equal(manifest.version, '1.26.0');
mkdirSync(out, { recursive: true });
async function replay(page: Page, url: string, key: string) {
  const archived = published?.rows[key];
  const { build, state } = archived?.trace ?? read(key + '.trace');
  assert.deepEqual(build, {
    revision: origin.revision,
    zip: origin.zip,
    version: origin.version,
  });
  assert.equal(page.context().browser()?.version(), state.chrome);
  const { view, track, time, backend } = state.scenario;
  const tape =
    published?.controls.get(key) ?? gunzipSync(readFileSync(join(referenceDir, key + '.f64.gz')));
  assert.equal(hash(tape), state.input);
  assert.equal(tape.length, state.vehicle.tick * 72);
  const collect = servedFiles(page, url, manifest);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
  });
  if (key.endsWith('webgl2'))
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  await page.addInitScript(installReplay, view ?? null);
  if (view) {
    await useLicense(page);
    await page.addInitScript(installClock, 1000 / 60);
  }
  const stop = await observe(page, url, !!view);
  await page.goto(url);
  if (view) {
    await page.locator('.title-drive').evaluate((el: HTMLButtonElement) => el.click());
    await page.locator('.hud-speed').waitFor({ state: 'attached' });
  } else {
    await page.click('.title-track');
    await page
      .locator('.ct-routes button')
      .nth(courses.findIndex((c) => c.id === track))
      .click();
    await page.locator('.ct-selects select').first().selectOption('ff_compact');
    await page.locator('.ct-selects select').last().selectOption(time);
    await page.evaluate(holdCircuit);
    await page.locator('.ct-go').evaluate((el: HTMLButtonElement) => el.click());
    await page.locator('.ct-live').waitFor({ state: 'attached' });
    await page.mouse.move(0, 0);
  }
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate((b) => window.zipReplay.load(b), tape.toString('base64'));
  if (view) {
    await page.evaluate(() => window.replayKeys(['']));
    assert(await page.evaluate(() => !!window.zipRenderer), 'Lost renderer observer');
    await stop();
    for (let i = 1; i < view.frame - 1; i += 15)
      await page.evaluate(
        (n) => window.replayKeys(Array(n).fill('')),
        Math.min(15, view.frame - 1 - i),
      );
    await page.waitForTimeout(100);
    await page.evaluate(() => window.replayKeys(['']));
  } else {
    assert(await page.evaluate(() => !!window.zipSession), 'Lost circuit observer');
    await stop();
    await page.evaluate(() => window.zipReplay.race());
  }
  const result = await page.evaluate(() => window.zipReplay.read());
  await page.waitForTimeout(180);
  const screenshot = await page.screenshot({ path: join(out, key + '.png') });
  const coverage = view ? null : await page.evaluate(() => window.zipReplay.coverage());
  const probe = layers
    ? await page.evaluate(isolateLayers, changedPixels(dir, key, output))
    : undefined;
  const { files, ranges } = await collect();
  assert.deepEqual(errors, []);
  assert(files[entry]);
  assert.equal(result.backend, backend);
  assert.equal(result.scale, 1);
  assert(
    result.calls > 0 && result.calls <= 100,
    JSON.stringify([key, result.calls, result.triangles, result.vehicle.tick]),
  );
  const trajectory = Buffer.from(result.trajectory).toString('hex');
  const row = {
    build: { revision: manifest.revision, zip: manifest.zip, version: manifest.version },
    ...(baseline ? { referenceBuild: build } : {}),
    key,
    files,
    ranges,
    coverage,
    probe,
    input: state.input,
    ...result,
    trajectory,
    png: hash(screenshot),
    reference: archived?.png ?? hash(readFileSync(join(referenceDir, key + '.png'))),
    ...(software ? { canvasControl: true } : {}),
  };
  writeFileSync(join(out, key + '.json'), JSON.stringify(row));
  assert.equal(trajectory, state.trajectory);
  assert.deepEqual(JSON.parse(JSON.stringify(result.camera)), state.camera);
  assert.deepEqual(JSON.parse(JSON.stringify(result.vehicle)), state.vehicle);
  if (view) {
    assert.equal(result.traffic, state.scenario.traffic);
    assert.equal(result.phase, state.scenario.phase);
  }
  const reference = archived?.result ?? read(key).result;
  assert.equal(result.calls, reference.calls);
  assert.equal(result.triangles, reference.triangles);
  console.log(
    key,
    state.vehicle.tick,
    result.calls,
    row.png === row.reference ? 'exact' : 'pixel review',
  );
}

const server = await preview({ build: { outDir: site }, preview: { host: '127.0.0.1', port: 0 } });
try {
  // Only for isolating drift in legacy canvas textures. The two
  // production reports always use unmodified Chrome defaults.
  const browser = await chromium.launch({
    channel: 'chrome',
    args: software ? ['--disable-accelerated-2d-canvas'] : [],
  });
  try {
    const visited = new Set<string>();
    for (const backend of ['webgpu', 'webgl2'])
      for (const name of [
        'broad',
        'merge',
        'parkway',
        'old-city',
        'S1',
        'S2',
        'S3',
        'S4',
        'S5',
        'S6',
      ]) {
        const key = name + '-' + backend;
        if (filter.length && !filter.includes(key) && !filter.includes(name)) continue;
        if (layers && !key.startsWith('S')) continue;
        visited.add(key);
        visited.add(name);
        if (layers && !changedPixels(dir, key, output).length) continue;
        const page = await browser.newPage({
          viewport: { width: 1280, height: 720 },
          deviceScaleFactor: 1,
          reducedMotion: 'no-preference',
        });
        try {
          await replay(page, server.resolvedUrls!.local[0]!, key);
        } finally {
          await page.close();
        }
      }
    for (const name of filter) assert(visited.has(name), 'Unknown scene ' + name);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
