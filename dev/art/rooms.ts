import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { chromium, type Page } from 'playwright';
import { preview } from 'vite';
import type { RawInputFrame } from '../../src/shared/types';
import { installClock } from '../browser/keyboard';
import { useLicense } from '../browser/licensed';
import { graphicsError } from '../browser/graphics-errors';
import { servedFiles } from './served';
import { zipSite } from './zip-site';
import { streetVisibility } from './street-submissions';
import { inspectRooms } from './room-probe';

const folder = process.argv[2];
assert(folder, 'Provide the directory containing the frozen ZIP and city traces');
const root = resolve(folder);
const { site, manifest, observe } = zipSite(root);
const isolate = process.argv.includes('--isolate');
if (isolate) assert(['1.38.0', '1.39.0'].includes(manifest.version));
const output = join(root, isolate ? 'rooms-isolated' : 'rooms');
mkdirSync(output, { recursive: true });
const server = await preview({ build: { outDir: site }, preview: { host: '127.0.0.1', port: 0 } });
const origin = server.resolvedUrls!.local[0]!;
const browser = await chromium.launch({ channel: 'chrome' });
const hash = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

async function run(page: Page, fallback: boolean) {
  const id = fallback ? 'old-city-webgl2' : 'old-city-webgpu';
  const { build, state } = JSON.parse(readFileSync(join(root, id + '.trace.json'), 'utf8'));
  assert.equal(build.zip, manifest.zip);
  assert.equal(state.scenario.view.id, 'old-city');
  assert.equal(state.scenario.seed, 20261219);
  assert.equal(state.vehicle.tick, 410);
  assert.equal(state.chrome, browser.version());
  const tape = gunzipSync(readFileSync(join(root, id + '.f64.gz')));
  assert.equal(hash(tape), state.input);
  assert.equal(tape.length, state.vehicle.tick * 72);
  const collect = servedFiles(page, origin, manifest);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
  });
  if (fallback)
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  await useLicense(page);
  await page.addInitScript(installClock, 1000 / 60);
  await page.addInitScript(
    ({ view, data }) => {
      const inputs = new Float64Array(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer);
      window.zipStart = (city, params) => {
        if (window.stanceCity) throw Error('New trip');
        window.stanceCity = city;
        const a = city.roadGraph.anchorById.get(view.pickup)!;
        city.setTimeOfDay(view.stage);
        city.setAutoCycleTime(false);
        city.sim.teleportToPose(
          a.pos.x - a.dirX * view.approach,
          a.pos.z - a.dirZ * view.approach,
          Math.atan2(-a.dirX, -a.dirZ),
        );
        Object.assign(params, {
          tier: 'standard_vip',
          pickupAnchorId: view.pickup,
          dropoffAnchorId: view.drop,
          autoAccept: true,
        });
        const step = city.step.bind(city);
        let cursor = 0;
        city.step = (_, dt) => {
          const i = 9 * cursor++;
          if (i >= inputs.length) throw Error('Unexpected extra step');
          const gear = inputs[i + 8];
          if (gear !== 0 && gear !== -1 && gear !== 1) throw Error('Invalid gear command');
          const input: RawInputFrame = {
            throttle: inputs[i]!,
            brake: inputs[i + 1]!,
            steer: inputs[i + 2]!,
            handbrake: inputs[i + 3]!,
            mouseSteerNorm: inputs[i + 4]!,
            freelookYaw: inputs[i + 5]!,
            freelookPitch: inputs[i + 6]!,
            isDigitalSteer: !!inputs[i + 7],
            gearShiftRequest: gear,
          };
          return step(input, dt);
        };
      };
    },
    { view: state.scenario.view, data: tape.toString('base64') },
  );
  const detach = await observe(page, origin, true);
  await page.goto(origin);
  await page.locator('.title-drive').evaluate((el: HTMLButtonElement) => el.click());
  await page.locator('.hud-speed').waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => window.replayKeys(['']));
  assert(await page.evaluate(() => !!window.zipRenderer && !!window.stanceCity));
  await detach();
  const rows = [];
  let walls: number[][] | undefined;
  let frame = 1;
  for (const mark of [30, 60, 90, 120, 150, 180, 203]) {
    while (frame < mark) {
      const n = Math.min(15, mark - frame);
      await page.evaluate((n) => window.replayKeys(Array(n).fill('')), n);
      frame += n;
    }
    const street = isolate ? await page.evaluate(streetVisibility, null) : undefined;
    const { png, walls: keys, ...info } = await page.evaluate(inspectRooms);
    if (street) assert(!(await page.evaluate(streetVisibility, street)).some(Boolean));
    if (walls) assert.deepEqual(walls, keys);
    else walls = keys;
    // The first drive update includes four ticks before the frame counter starts.
    assert.equal(info.tick, mark * 2 + 4);
    if (mark === 203) {
      assert.deepEqual(info.pos, state.vehicle.position);
      assert.equal(info.speed, state.vehicle.speedKmh);
    }
    assert.equal(info.scale, 1);
    assert.equal(info.backend, state.scenario.backend);
    assert(info.calls > 0 && info.calls <= 100);
    const images: Record<string, string> = {};
    for (const [name, str] of Object.entries(png)) {
      const buffer = Buffer.from(str, 'base64');
      images[name] = hash(buffer);
      writeFileSync(join(output, id + '-' + frame + '-' + name + '.png'), buffer);
    }
    console.log(id, mark, info.calls, keys.filter((k) => k[1]! % 1 === 0.5).length, info.delta);
    rows.push({ ...info, images, street });
  }
  const responses = await collect();
  assert.deepEqual(errors, []);
  writeFileSync(
    join(output, id + '.json'),
    JSON.stringify({
      build,
      id,
      chrome: browser.version(),
      input: hash(tape),
      responses,
      walls,
      rows,
    }),
  );
}
try {
  for (const fallback of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    try {
      await run(page, fallback);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
