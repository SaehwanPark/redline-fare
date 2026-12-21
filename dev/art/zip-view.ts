import { chromium, type Page } from 'playwright';
import { preview } from 'vite';
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { installClock } from '../browser/keyboard';
import { useLicense } from '../browser/licensed';
import { courses } from '../../src/shared/circuit/setup';
import { changedPixels, isolateLayers } from './zip-layers';
import { installReplay, holdCircuit } from './zip-driver';

const [folder, ...options] = process.argv.slice(2);
assert(folder, 'Pass the evidence directory with a verified site and input traces');
const dir = resolve(folder);
const site = join(dir, 'site');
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
const assets = join(site, 'assets');
const entries = readdirSync(assets).filter((f) => /^index-.*\.js$/.test(f));
assert.equal(entries.length, 1);
const entry = 'assets/' + entries[0]!;
const source = readFileSync(join(site, entry), 'utf8');
const read = (key: string) => JSON.parse(readFileSync(join(dir, key + '.json'), 'utf8'));
const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const manifest = read('candidate');
if (layers || software) assert.equal(manifest.version, '1.26.0');
mkdirSync(out, { recursive: true });
for (const [name, info] of Object.entries<{ sha256: string }>(manifest.files))
  assert.equal(hash(readFileSync(join(site, name))), info.sha256, name);

// DevTools can capture a reference without patching the shipped scripts.
// Resolve unique method entries only in this verified application module.
// Disable the probes before running the long part of the tape.
async function observe(page: Page, url: string, city: boolean) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Debugger.enable');
  async function bind(pattern: RegExp, condition: (arg: string) => string) {
    const locations = [...source.matchAll(pattern)];
    assert.equal(locations.length, 1, String(pattern));
    const m = locations[0]!;
    const head = source.slice(0, m.index + m[0].length);
    await cdp.send('Debugger.setBreakpointByUrl', {
      url: new URL(entry, url).href,
      lineNumber: head.split('\n').length - 1,
      columnNumber: head.length - head.lastIndexOf('\n') - 1,
      condition: '(' + condition(m[1] ?? '') + ',false)',
    });
  }
  if (city) {
    await bind(
      /spawnCall\(([\w$]+)\)\{(?=let [\w$]+=this\.sim\.getSnapshot\(\);return this\.dispatch\.spawnCall)/g,
      (arg) => 'window.zipStart(this,' + arg + ')',
    );
    await bind(/renderFrame\([^)]*\)\{(?=this\.interpPos)/g, () => 'window.zipRenderer=this');
  } else {
    await bind(
      /(?=let\{sim:[\w$]+,renderer:[\w$]+\}=([\w$]+),)/g,
      (arg) => 'window.zipSession=' + arg,
    );
  }
  return async () => {
    await cdp.send('Debugger.disable');
    await cdp.detach();
  };
}

async function replay(page: Page, url: string, key: string) {
  const { build, state } = read(key + '.trace');
  assert.deepEqual(build, {
    revision: manifest.revision,
    zip: manifest.zip,
    version: manifest.version,
  });
  assert.equal(page.context().browser()?.version(), state.chrome);
  const { view, track, time, backend } = state.scenario;
  const tape = gunzipSync(readFileSync(join(dir, key + '.f64.gz')));
  assert.equal(hash(tape), state.input);
  assert.equal(tape.length, state.vehicle.tick * 72);
  const requests: Promise<void>[] = [];
  const ranges: string[] = [];
  const files: Record<string, string> = {};
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || /validation error|shader error/i.test(m.text()))
      errors.push(m.text());
  });
  page.on('response', (r) => {
    if (!r.url().startsWith(url)) return;
    const name = new URL(r.url()).pathname.slice(1) || 'index.html';
    // Chrome may discard the bytes of a media range once buffered. Check
    // the requested interval and the complete file served at the same URL.
    async function verify() {
      if (r.status() === 206) {
        const range = r.headers()['content-range'] ?? '';
        const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
        assert(m && name.endsWith('.ogg'));
        assert.equal(Number(m[3]), manifest.files[name].bytes);
        assert(Number(m[1]) <= Number(m[2]) && Number(m[2]) < Number(m[3]));
        ranges.push(name + ' ' + range);
        const full = await page.request.get(r.url());
        assert.equal(full.status(), 200);
        files[name] = hash(await full.body());
      } else {
        assert.equal(r.status(), 200);
        files[name] = hash(await r.body());
      }
    }
    requests.push(
      verify().catch((e) => {
        errors.push(name + ' ' + e.message);
      }),
    );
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
  await Promise.all(requests);
  assert.deepEqual(errors, []);
  for (const name of Object.keys(files))
    assert.equal(files[name], manifest.files[name]?.sha256, name);
  assert(
    files[entry] &&
      files['index.html'] &&
      Object.keys(files).some((n) => n.includes('vendor-rapier')),
  );
  assert.equal(result.backend, backend);
  assert.equal(result.scale, 1);
  assert(
    result.calls > 0 && result.calls <= 100,
    JSON.stringify([key, result.calls, result.triangles, result.vehicle.tick]),
  );
  const trajectory = Buffer.from(result.trajectory).toString('hex');
  const row = {
    build,
    key,
    files,
    ranges,
    coverage,
    probe,
    input: state.input,
    ...result,
    trajectory,
    png: hash(screenshot),
    reference: hash(readFileSync(join(dir, key + '.png'))),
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
  const reference = read(key).result;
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
