import { graphicsError } from '../browser/graphics-errors';
// Sample a stationary car on the approach to every pickup using the
// original release. Compare this to the driving tests separately.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright';
import { preview } from 'vite';
import { PHILLY_GRAPH as graph } from '../../src/data/philly-city';
import type { CitySimulation } from '../../src/core';
import { installClock } from '../browser/keyboard';
import { useLicense } from '../browser/licensed';
import { pickupPin } from './pickup-pin';
import { boardAtCurb, installCurbClock } from './curb-ride';
import { measureCurbTrim } from './curb-trim';
import { servedFiles } from './served';
import type {} from './zip-driver';
import { zipSite } from './zip-site';

declare global {
  interface Window {
    curbTest: { city: CitySimulation; pose: number };
  }
}
type Target = {
  pickup: string;
  drop: string;
  stage: 'midday' | 'late_night';
  approach: number;
};

function stageCurb({ pickup, drop, stage, approach }: Target) {
  window.zipStart = (city, options) => {
    if (window.curbTest) throw Error('Second call during pickup');
    const a = city.roadGraph.anchorById.get(pickup)!;
    city.setTimeOfDay(stage);
    city.setAutoCycleTime(false);
    city.sim.teleportToPose(
      a.pos.x - a.dirX * approach,
      a.pos.z - a.dirZ * approach,
      Math.atan2(-a.dirX, -a.dirZ),
    );
    window.curbTest = { city, pose: city.sim.getPoseRevision() };
    Object.assign(options, {
      tier: 'standard_vip',
      pickupAnchorId: pickup,
      dropoffAnchorId: drop,
      autoAccept: true,
    });
  };
}

function inspect() {
  const { city, pose } = window.curbTest;
  const r = window.zipRenderer!;
  const eye = r['cameraRig'].camera;
  const marker = r['cityOverlays']!['curb'];
  const sign = marker['sign'];
  if (!sign.visible || !marker['pad'].visible || sign.material.map !== marker['pickup'])
    throw Error('Pickup missing');
  const foot = sign.getWorldPosition(sign.position.clone()).applyMatrix4(eye.matrixWorldInverse);
  const pixels = (360 * eye.projectionMatrix.elements[5]!) / -foot.z;
  const side = sign.scale.x * pixels;
  const pin = {
    x: 640 + foot.x * pixels - sign.center.x * side,
    y: 360 - foot.y * pixels - (1 - sign.center.y) * side,
    side,
  };
  const v = city.getVehicleSnapshot();
  if (city.sim.getPoseRevision() !== pose) throw Error('Unexpected pose change');
  const { drawCalls, triangles, drsScale, backendName } = r.stats;
  return {
    pin,
    stage: city.traffic.getTimeOfDay(),
    phase: city.dispatch.getPhase(),
    position: v.position,
    tick: v.tick,
    hits: v.totalCollisions,
    drawCalls,
    triangles,
    drsScale,
    backendName,
  };
}

// Do the hidden pass after both HUD captures, and restore the original
// visibility in the same frame even if a readback fails.
function silhouette() {
  const r = window.zipRenderer!;
  const { scene } = r['built'],
    backend = r['renderer'],
    eye = r['cameraRig'].camera;
  const figure = scene.getObjectByName('Waiting passenger');
  if (!figure?.visible) return null;
  const foot = figure.position.clone().project(eye);
  const cx = Math.round((1 + foot.x) * 640);
  const cy = Math.round((1 - foot.y) * 360);
  if (cx < 48 || cx > 1232 || cy < 84 || cy > 708) throw Error('Clipped waiting area');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.globalCompositeOperation = 'copy';
  const probe = {
    read() {
      backend.render(scene, eye.clone());
      ctx.drawImage(backend.domElement, cx - 48, cy - 84, 96, 96, 0, 0, 96, 96);
      return ctx.getImageData(0, 0, 96, 96).data;
    },
    difference(a: Uint8ClampedArray, b: Uint8ClampedArray, i: number) {
      return Math.max(
        Math.abs(a[i]! - b[i]!),
        Math.abs(a[i + 1]! - b[i + 1]!),
        Math.abs(a[i + 2]! - b[i + 2]!),
      );
    },
  };
  const normal = probe.read();
  let background;
  try {
    figure.visible = false;
    background = probe.read();
  } finally {
    figure.visible = true;
  }
  const restored = probe.read();
  let changed = 0,
    upper = 0,
    repeat = 0;
  for (let i = 0; i < normal.length; i += 4) {
    if (probe.difference(normal, restored, i) > 1) {
      repeat++;
      continue;
    }
    if (
      Math.min(probe.difference(normal, background, i), probe.difference(restored, background, i)) <
      8
    )
      continue;
    changed++;
    // More than 20 px above the feet excludes the contact shadow.
    if (i < 64 * 96 * 4) upper++;
  }
  return { x: figure.position.x, z: figure.position.z, cx, cy, changed, upper, repeat };
}

const [, , folder, ...args] = process.argv;
const trim = args.find((flag) => flag.startsWith('--trim='))?.slice(7);
const board = args.includes('--board');
const bounds = args.includes('--bounds');
if (bounds) assert(trim);
const ids = args.filter((k) => k !== '--board' && !k.startsWith('--trim=') && k !== '--bounds');
if (trim) assert(board && ids.length === 1);
assert(folder);
const dir = resolve(folder);
const { site, manifest, observe } = zipSite(dir);
const out = trim
  ? join(resolve(trim), manifest.version)
  : join(dir, board ? 'curb-rides' : 'curbs');
mkdirSync(out, { recursive: true });
async function record(page: Page, url: string, backend: string, target: Target) {
  const key = [target.pickup, target.stage, backend].join('-');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
  });
  const received = servedFiles(page, url, manifest);
  if (backend === 'WebGL2')
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  await useLicense(page);
  await page.addInitScript(installClock, 1000 / 60);
  await page.addInitScript(stageCurb, target);
  const stop = await observe(page, url, true);
  await page.goto(url);
  if (board) await page.evaluate(installCurbClock);
  await page.locator('.title-drive').evaluate((e: HTMLButtonElement) => e.click());
  await page.locator('.hud-speed').waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => window.replayKeys(['']));
  await stop();
  await page.evaluate(() => window.replayKeys(Array(20).fill('')));
  await page.evaluate(() => window.zipRenderer!.afterSubmission());
  const check = await page.evaluate(inspect);
  if (trim) {
    const frames = await page.evaluate(measureCurbTrim, { version: manifest.version, bounds });
    const receipt = await received();
    const chrome = page.context().browser()!.version();
    const row = { target, backend, chrome, check, receipt, errors, frames };
    writeFileSync(join(out, key + '.json'), JSON.stringify(row));
    console.log(key, frames.length, frames[0], frames.at(-1));
    assert.deepEqual(errors, []);
    return;
  }
  if (board) {
    const frames = await boardAtCurb(page, target.pickup);
    assert.equal(frames[0]?.tick, 46);
    assert.equal(check.tick, frames[0]?.tick);
    const receipt = await received();
    const row = {
      target,
      backend,
      chrome: page.context().browser()!.version(),
      check,
      receipt,
      errors,
      frames,
      intervalMs: 1000 / 60,
      heldFrames: 96,
    };
    writeFileSync(join(out, key + '.json'), JSON.stringify(row));
    const end = frames.at(-1)!;
    console.log(
      key,
      frames.length,
      end.tick,
      end.phase,
      end.hits,
      end.pose,
      end.distance,
      Math.max(...frames.map((f) => f.calls)),
      frames[0]!.cars.length,
    );
    assert.deepEqual(errors, []);
    return;
  }
  const png = await page.screenshot({ path: join(out, key + '.png') });
  const marker = await pickupPin(page, join(out, key + '-icon.png'), check.pin);
  const human = await page.evaluate(silhouette);
  const receipt = await received();
  const row = {
    target,
    backend,
    chrome: page.context().browser()!.version(),
    check,
    marker,
    human,
    receipt,
    errors,
    image: createHash('sha256').update(png).digest('hex'),
  };
  writeFileSync(join(out, key + '.json'), JSON.stringify(row));
  console.log(
    key,
    check.tick,
    check.hits,
    check.phase,
    check.drawCalls,
    human?.changed,
    human?.upper,
    human?.repeat,
    marker.contrast,
    marker.blue,
  );
  assert.deepEqual(errors, []);
  assert.equal(check.backendName, backend === 'WebGPU' ? backend : 'WebGPU→WebGL2');
  assert.equal(check.stage, target.stage);
  assert(check.drawCalls > 0 && check.drawCalls <= 100 && check.drsScale === 1);
}

const server = await preview({ build: { outDir: site }, preview: { host: '127.0.0.1', port: 0 } });
try {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const anchors = graph.curbAnchors;
    for (const backend of ['WebGPU', 'WebGL2'])
      for (const [i, a] of anchors.entries()) {
        if (ids.length && !ids.includes(a.id)) continue;
        for (const stage of ['midday', 'late_night'] as const) {
          const page = await browser.newPage({
            viewport: { width: 1280, height: 720 },
            deviceScaleFactor: 1,
            reducedMotion: 'no-preference',
          });
          try {
            await record(page, server.resolvedUrls!.local[0]!, backend, {
              stage,
              pickup: a.id,
              drop: anchors[(i + 17) % anchors.length]!.id,
              approach: 18,
            });
          } finally {
            await page.close();
          }
        }
      }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
