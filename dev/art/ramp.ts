import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { chromium, type Page } from 'playwright';
import { preview } from 'vite';
import { graphicsError } from '../browser/graphics-errors';
import { installClock } from '../browser/keyboard';
import { useLicense } from '../browser/licensed';
import { servedFiles } from './served';
import { zipSite } from './zip-site';
import { installReplay } from './zip-driver';
import { lampTable } from './ramp-lamps';
import { adjacentCar } from './ramp-probe';

const cases = [
  { seed: 20261219, id: 32, ticks: [1260, 1342] },
  { seed: 20261221, id: 22, ticks: [260, 310, 348] },
  { seed: 20261397, id: 1, ticks: [800, 980, 1060, 1080] },
];
const root = process.argv[2];
assert(root, 'Supply the ZIP and the C2 input tape');
const dir = resolve(root),
  out = join(dir, 'ramp');
const baseline = process.argv[3];
const { manifest, site, observe } = zipSite(dir);
assert.equal(!baseline, manifest.version === '1.26.0');
mkdirSync(out, { recursive: true });
const server = await preview({ build: { outDir: site }, preview: { host: '127.0.0.1', port: 0 } });
const url = server.resolvedUrls!.local[0]!;
const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const browser = await chromium.launch({ channel: 'chrome' });

async function replay(page: Page, test: (typeof cases)[number], api: string) {
  const { id, seed, ticks } = test;
  const key = 'merge-' + api;
  const { build, state } = JSON.parse(readFileSync(join(dir, key + '.trace.json'), 'utf8'));
  assert.equal(build.zip, manifest.zip);
  assert.equal(state.scenario.view.id, 'merge');
  assert.equal(state.chrome, browser.version());
  const tape = gunzipSync(readFileSync(join(dir, key + '.f64.gz')));
  assert.equal(tape.length, 1342 * 72);
  assert.equal(hash(tape), state.input);
  const stem = seed + '-' + api;
  const bench = baseline === '--lamps';
  const source =
    !bench && baseline
      ? JSON.parse(readFileSync(join(baseline, 'ramp', stem + '.json'), 'utf8'))
      : null;
  const collect = servedFiles(page, url, manifest);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
  });
  if (api === 'webgl2')
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  const view = { ...state.scenario.view, populateRamp: true };
  if (bench) view.stage = seed === 20261219 ? 'midday' : 'late_night';
  await page.addInitScript(installReplay, view);
  await useLicense(page);
  await page.addInitScript(installClock, 1000 / 60);
  const stop = await observe(page, url, true);
  await page.goto(url + '?seed=' + seed);
  await page.locator('.title-drive').evaluate((button: HTMLButtonElement) => button.click());
  await page.locator('.hud-speed').waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate((data) => window.zipReplay.load(data), tape.toString('base64'));
  await page.evaluate(() => window.replayKeys(['']));
  assert(await page.evaluate(() => !!window.zipRenderer));
  await stop();
  if (bench) {
    const base = join(out, view.stage + '-' + api);
    const rows = await lampTable(page, base);
    const responses = await collect();
    assert.deepEqual(errors, []);
    assert(
      rows.every(
        (row) =>
          row.stage === view.stage && row.backend === state.scenario.backend && row.tick === 246,
      ),
    );
    writeFileSync(
      base + '.json',
      JSON.stringify({
        seed,
        api,
        build,
        chrome: browser.version(),
        stage: view.stage,
        rows,
        responses,
      }),
    );
    console.log(api, view.stage, rows.length, rows[0]!.glow);
    return;
  }
  const rows = [];
  const clearance = [];
  const sweep = seed === 20261397 ? Array.from({ length: 81 }, (_, i) => 1000 + 2 * i) : [];
  let frame = 1;
  for (const tick of [...new Set([...ticks, ...sweep, 1342])].sort((a, b) => a - b)) {
    const last = (tick - 4) / 2;
    while (frame < last - 1) {
      const n = Math.min(15, last - frame - 1);
      await page.evaluate((n) => window.replayKeys(Array(n).fill('')), n);
      frame += n;
    }
    if (ticks.includes(tick)) await page.waitForTimeout(80);
    await page.evaluate(() => window.replayKeys(['']));
    frame++;
    if (sweep.includes(tick)) {
      const f = await page.evaluate(adjacentCar, { id, shapeOnly: true });
      assert.equal(f.tick, tick);
      assert.equal(f.impacts, 0);
      clearance.push(f);
    }
    if (!ticks.includes(tick)) continue;
    const name = join(out, stem + '-' + tick);
    const image = await page.screenshot({ path: name + '-hud.png' });
    const row = { tick, hud: hash(image), layers: [] as unknown[] };
    for (const mode of source ? ['live', 'fixed'] : ['live']) {
      const reference: number[] | undefined =
        mode === 'fixed' ? source.rows[rows.length].layers[0].camera : undefined;
      const { png, ...info } = await page.evaluate(adjacentCar, { id, reference });
      assert(png);
      assert.equal(info.tick, tick);
      assert.equal(info.impacts, 0);
      assert.equal(info.backend, state.scenario.backend);
      assert.equal(info.scale, 1);
      assert(info.calls > 0 && info.calls <= 100);
      const images: Record<string, string> = {};
      for (const [k, str] of Object.entries(png)) {
        const bytes = Buffer.from(str, 'base64');
        images[k] = hash(bytes);
        writeFileSync(name + '-' + mode + '-' + k + '.png', bytes);
      }
      row.layers.push({ mode, ...info, images });
      console.log(stem, tick, mode, info.calls, info.instances, info.brakes, info.other.braking);
    }
    rows.push(row);
  }
  const { trajectory, vehicle, traffic, phase } = await page.evaluate(() =>
    window.zipReplay.read(),
  );
  const responses = await collect();
  assert.deepEqual(errors, []);
  assert.equal(Buffer.from(trajectory).toString('hex'), state.trajectory);
  assert.deepEqual(JSON.parse(JSON.stringify(vehicle)), state.vehicle);
  assert.equal(phase, state.scenario.phase);
  const report = {
    seed,
    id,
    api,
    build,
    chrome: browser.version(),
    input: state.input,
    trajectory: state.trajectory,
    phase,
    traffic: JSON.parse(traffic!),
    responses,
    clearance,
    rows,
  };
  writeFileSync(join(out, stem + '.json'), JSON.stringify(report));
}
try {
  for (const test of baseline === '--lamps' ? cases.slice(0, 2) : cases)
    for (const api of ['webgpu', 'webgl2']) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      try {
        await replay(page, test, api);
      } finally {
        await page.close();
      }
    }
} finally {
  await browser.close();
  await server.close();
}
