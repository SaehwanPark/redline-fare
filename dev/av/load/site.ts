import { preview } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { settings } from './site-state';
import { saveKey, installClock } from '../../browser/keyboard';
import { installDrawCounter } from '../../browser/draw-calls';
import { graphicsError } from '../../browser/graphics-errors';
import { hash } from '../../mountain/site';

declare global {
  interface Window {
    vehicleProbe: { textures: number; impulse: number; terminated: number };
  }
}
function watch() {
  const probe = (window.vehicleProbe = { textures: 0, impulse: 0, terminated: 0 });
  const material = Worker;
  window.Worker = class extends material {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options);
      this.addEventListener('message', (msg) => {
        if (msg.data?.type === 'transcode') probe.textures++;
      });
    }
    override terminate() {
      probe.terminated++;
      super.terminate();
    }
  };
  const make = BaseAudioContext.prototype.createConvolver;
  BaseAudioContext.prototype.createConvolver = function () {
    const node = make.call(this);
    probe.impulse++;
    return node;
  };
}
const directory = process.env.DRIVE_BUILD_DIR ?? 'dist';
const root = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/av/64b';
mkdirSync(root, { recursive: true });
const base = '/drive-lets-drive/';
const server = await preview({
  base,
  build: { outDir: directory },
  preview: { host: '127.0.0.1', port: 0 },
});
const url = server.resolvedUrls!.local[0]!;
assert.equal(new URL(url).pathname, base);
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--autoplay-policy=no-user-gesture-required'],
});
try {
  for (const gl of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const backend = gl ? 'gl' : 'gpu';
    const errors: string[] = [];
    const missing = new Set<string>();
    const responses: Promise<{ name: string; sha256: string }>[] = [];
    page.on('console', (m) => {
      if (graphicsError.test(m.text()) || (m.type() === 'error' && !m.text().includes('404'))) {
        console.error(m.text());
        errors.push(m.text());
      }
    });
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    page.on('response', (r) => {
      const path = new URL(r.url()).pathname;
      if (r.status() >= 400) {
        if (failed && r.status() === 404 && path.startsWith(base + 'av/pilot/')) missing.add(path);
        else errors.push(r.status() + ' ' + path);
      }
      if (!/\/av\/pilot\/|\/assets\/(basis_transcoder|vehicle-parts)-/.test(path)) return;
      if (!r.ok()) {
        console.log(backend, r.status(), path);
        return;
      }
      responses.push(
        (async () => {
          assert(path.startsWith(base));
          const name = path.slice(base.length);
          const bytes = await r.body();
          const sha256 = hash(bytes);
          assert.equal(sha256, hash(readFileSync(join(directory, name))));
          return { name, sha256 };
        })(),
      );
    });
    await page.addInitScript(installClock, 50);
    await page.addInitScript(installDrawCounter, gl);
    await page.addInitScript(watch);
    await page.addInitScript((values) => {
      for (const [k, v] of Object.entries(values)) localStorage.setItem(k, v);
    }, settings);
    let failed = true;
    await page.route('**/av/pilot/**', (route) =>
      failed ? route.fulfill({ status: 404, body: '' }) : route.continue(),
    );
    const enter = async () => {
      await page.goto(url + '?center=practice&skip=1&vehicle=fr_coupe&mode=Sport&surface=asphalt');
      await page.locator('.dc').waitFor({ state: 'attached' });
    };
    const advance = (n: number, key = 'W') =>
      page.evaluate(([n, key]) => window.replayKeys(new Array<string>(n).fill(key)), [
        n,
        key,
      ] as const);
    const ready = async () => {
      await page.waitForFunction(
        () => window.vehicleProbe.terminated >= 1 && window.vehicleProbe.impulse === 1,
        undefined,
        { timeout: 12000, polling: 50 },
      );
      const probe = await page.evaluate(() => window.vehicleProbe);
      assert.deepEqual(probe, { textures: 2, terminated: 1, impulse: 1 });
      return probe;
    };
    const shot = async (name: string) => {
      const path = join(root, 'site-' + backend + '-' + name + '.jpg');
      await page.screenshot({ path, quality: 96 });
      return hash(readFileSync(path));
    };
    await enter();
    await advance(50);
    const speed = Number(await page.locator('.dc-speed > b').innerText());
    assert(speed > 15, 'Fallback failed to drive at ' + speed);
    const before = await shot('before');
    const empty = await page.evaluate(() => window.vehicleProbe);
    assert(missing.has(base + 'av/pilot/intake.ogg') && missing.size >= 2);
    assert.deepEqual(empty, { textures: 0, impulse: 0, terminated: 0 });
    failed = false;
    await page.evaluate(() => window.replayKeys([''], 0));
    await page.keyboard.press('r');
    await advance(1);
    const retry = await ready();
    await advance(49);
    const resumed = Number(await page.locator('.dc-speed > b').innerText());
    const after = await shot('after');
    assert.notEqual(before, after);
    await enter();
    await advance(1);
    const direct = await ready();
    await advance(49);
    const returned = Number(await page.locator('.dc-speed > b').innerText());
    assert.equal(speed, returned);
    assert.equal(resumed, speed);
    const api = await page.evaluate(() => window.drawCount);
    assert(gl ? api.webgl2 > 0 : api.webgpu > 0);
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), saveKey), settings[saveKey]);
    const paths = await Promise.all(responses);
    const names = new Set(paths.map((r) => r.name));
    assert.equal(names.size, 7);
    for (const name of names) assert.equal(paths.filter((r) => r.name === name).length, 2, name);
    assert.deepEqual(errors, []);
    writeFileSync(
      join(root, 'site-' + backend + '.json'),
      JSON.stringify(
        {
          backend,
          base,
          version: browser.version(),
          speed,
          resumed,
          returned,
          before,
          after,
          retry,
          direct,
          missing: [...missing],
          paths,
        },
        null,
        2,
      ) + '\n',
    );
    console.log(backend, speed, resumed, returned, retry, paths.length);
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
