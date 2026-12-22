import { graphicsError } from './graphics-errors';
import { useLicense } from './licensed';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { installClock } from './keyboard';
import { views } from './streets-observer';
import { pickupPin } from '../art/pickup-pin';
import { captureBuild } from '../art/record';

type Frame = ReturnType<Window['readStreetView']>;
const variants = ['default', 'wide', 'far', 'velocity'] as const;
const viewport = { width: 1280, height: 720 };

async function run(
  browser: Browser,
  url: string,
  view: (typeof views)[number],
  variant: string,
  dir: string,
  backend?: 'WebGPU' | 'WebGL2',
) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
  });
  if (backend === 'WebGL2')
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  await page.addInitScript(installClock, 1000 / 60);
  await useLicense(page);
  await page.goto(url + '?view=' + view.id + '&camera=' + variant + (backend ? '&pins' : ''));
  await page.locator('.title-drive').evaluate((button: HTMLButtonElement) => button.click());
  await page.locator('.hud-speed').waitFor({ state: 'attached' });
  const samples: Frame[] = [];
  const pins = [];
  let time = 0;
  const base = join(dir, view.id + '-' + variant);
  for (let delta = -120; delta <= 120; delta += 10) {
    const target = view.frame + delta;
    while (time < target) {
      const n = Math.min(12, target - time);
      await page.evaluate((n) => window.replayKeys(Array(n).fill('')), n);
      time += n;
    }
    const sample = await page.evaluate(() => window.readStreetView());
    assert(
      sample.projection &&
        sample.frame === target &&
        sample.scale === 1 &&
        sample.peakCalls <= 100 &&
        sample.impacts === 0,
    );
    if (!delta) assert(Math.hypot(sample.x - view.x, sample.z - view.z) < 0.01);
    if (backend) assert(sample.backend.endsWith(backend));
    if (backend && view.id === 'old-city') {
      assert(sample.projection.pin);
      const pin = await pickupPin(
        page,
        base + '-pin-' + sample.tick + '.png',
        sample.projection.pin,
      );
      pins.push({ tick: sample.tick, ...pin });
    }
    if (delta % 120 === 0) await page.screenshot({ path: base + '-' + target + '.png' });
    samples.push(sample);
  }
  writeFileSync(base + '.json', JSON.stringify(samples, null, 2) + '\n');
  if (pins.length) {
    writeFileSync(base + '.pins.json', JSON.stringify(pins));
    assert.equal(pins.length, 25);
    for (const p of pins)
      assert(p.contrast >= 75 && p.blue >= 24, base + ' pickup pin at ' + p.tick);
  }
  assert.deepEqual(errors, []);
  await page.close();
  return samples;
}
function summarize(samples: Frame[]) {
  const projections = samples.map((s) => s.projection!);
  const markers = projections.flatMap((p) => p.markers);
  const stops = projections.map((p) => p.curb).filter((status) => status !== null);
  return {
    fov: projections[12]!.fov.toFixed(1),
    roofY: projections[12]!.roofY.toFixed(1),
    visibleSamples: projections.filter((p) => p.markers.some((m) => m.status === 'clear')).length,
    markers: markers.length,
    turns: markers.filter((m) => m.corner).length,
    brake: markers.filter((m) => m.braking).length,
    stops: stops.length,
    outside: markers.filter((m) => m.status === 'outside').length,
    covered: markers.filter((m) => m.status === 'car').length,
    hiddenStop: stops.filter((s) => s !== 'clear').length,
  };
}
export async function compareCameras(
  browser: Browser,
  url: string,
  dir: string,
  backend?: 'WebGPU' | 'WebGL2',
) {
  mkdirSync(dir, { recursive: true });
  const summary = [];
  for (const view of views) {
    let original: Frame[] = [];
    for (const variant of variants) {
      const samples = await run(browser, url, view, variant, dir, backend);
      if (variant === 'default') original = samples;
      for (const [i, sample] of samples.entries()) {
        const reference = original[i]!;
        for (const key of ['tick', 'x', 'z', 'speedKmh', 'yaw', 'stage', 'phase'] as const)
          assert.equal(sample[key], reference[key], key);
      }
      if (variant === 'wide')
        assert(Math.abs(samples[0]!.projection!.fov - original[0]!.projection!.fov - 5) < 0.01);
      const result = summarize(samples);
      if (view.id === 'merge' && variant === 'default')
        assert.equal(
          result.visibleSamples,
          samples.length,
          'No turn marker ahead at an I-676 sample',
        );
      summary.push({ scene: view.id, variant, ...result });
      console.log('Compared', view.id, variant);
    }
  }
  console.table(summary);
  writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  if (backend)
    writeFileSync(
      join(dir, 'browser.json'),
      JSON.stringify({ chrome: browser.version(), build: captureBuild() }),
    );
}
