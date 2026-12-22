import { ghostOpacity } from './ghost-opacity';
import { graphicsError } from '../browser/graphics-errors';
import { fixedCamera } from './fixed-camera';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { chromium, type Browser } from 'playwright';
import type { SessionHooks } from '../../src/center-session';
import { VEHICLE_PRESET_ORDER, type VehicleId } from '../../src/shared/presets';
import { courses, type CourseId } from '../../src/shared/circuit/setup';
import { withPreview } from '../circuit/preview';
import type {} from '../circuit/film-probe';
import type {} from './trace';
import { sourceRevision } from '../headless/revision';
import { wheelStudy } from './mounts';

declare global {
  interface Window {
    circuitHooks: SessionHooks;
  }
}
const out = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/fleet';
const revision = sourceRevision();
const subset = process.argv.includes('--one');
const mounts = process.argv.includes('--mounts');
mkdirSync(out, { recursive: true });

async function visit(
  browser: Browser,
  url: string,
  backend: string,
  car: VehicleId,
  track: CourseId,
  time: string,
) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  });
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
  });
  try {
    if (backend === 'webgl2')
      await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
    await page.goto(url + '?art');
    await page.click('.title-track');
    await page
      .locator('.ct-routes button')
      .nth(courses.findIndex((c) => c.id === track))
      .click();
    await page.locator('.ct-selects select').first().selectOption(car);
    await page.locator('.ct-selects select').last().selectOption(time);
    await page.click('.ct-go');
    await page.waitForSelector('.ct-live');
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.fonts.ready);
    if (mounts) {
      await wheelStudy(page, out, track, backend);
    } else {
      const lap = time === 'midday' ? 1 : 2;
      // Straight at the end of a lap in daylight. Brake behind the ghost
      // at 11 km on the night comparison (S5).
      const start = await page.evaluate(
        (lap) => window.circuitFootage.prepare(lap, lap === 1 ? 5050 : 11000, 60),
        lap,
      );
      assert.equal(start.car, car);
      for (const view of ['chase', 'hood']) {
        if (view === 'hood') await page.keyboard.press('v');
        const data = await page.evaluate(async () => {
          const result = window.circuitFootage.next();
          const { renderer } = window.circuitHooks;
          const { camera, trajectory, inputs, vehicle } = await window.artTrace();
          const mesh = renderer['ghostCar']?.mesh;
          const ghost = mesh?.visible
            ? {
                opacity: mesh.material.opacity,
                transparent: mesh.material.transparent,
                depthWrite: mesh.material.depthWrite,
                position: mesh.position.toArray(),
              }
            : null;
          const raw = Uint8Array.from(atob(inputs), (c) => c.charCodeAt(0));
          const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)));
          return {
            result,
            state: { camera, trajectory, hash, vehicle, ghost, hood: renderer.hoodView },
          };
        });
        const { state, result } = data;
        assert.equal(state.hood, view === 'hood');
        assert.equal(result.ghost, lap === 2);
        assert.equal(result.lap, lap);
        assert.equal(state.vehicle.totalCollisions, 0);
        assert.equal(result.scale, 1);
        assert(
          result.calls > 0 && result.calls <= 100 && result.backend.toLowerCase().endsWith(backend),
        );
        if (state.ghost) {
          assert(state.ghost.transparent && !state.ghost.depthWrite);
          // This straight is beyond the fade zone in all eight cars.
          // The 1.30 lighting pass raised the tint from 0.44 to 0.49.
          assert.equal(state.ghost.opacity, 0.49, car + ' ghost opacity');
        }
        if (lap === 2) assert(state.ghost, car + ' has no visible ghost');
        const name = [car, time, view, backend].join('-'),
          base = join(out, name);
        await page.waitForTimeout(110);
        const png = await page.screenshot({ path: base + '.png' });
        const blend = state.ghost ? await page.evaluate(ghostOpacity) : null;
        if (blend) {
          assert.equal(blend.changed, 0, name + ' changed on restore');
          assert(
            blend.translucent > 0 && blend.translucent <= blend.visible,
            name + ' opaque or missing ghost ' + JSON.stringify(blend),
          );
        }
        const item = {
          blend,
          name,
          ...fixedCamera,
          revision,
          start,
          ...data,
          sha256: createHash('sha256').update(png).digest('hex'),
        };
        const prior = process.env.REDLINE_COMPARE_DIR;
        if (prior) {
          const old = JSON.parse(readFileSync(join(prior, name + '.json'), 'utf8'));
          assert.deepEqual(JSON.parse(JSON.stringify(state)), old.state);
          assert.deepEqual(start, old.start);
          assert.equal(result.tick, old.result.tick);
        }
        writeFileSync(base + '.json', JSON.stringify(item));
        console.log(name, result.tick, result.calls, state.ghost?.opacity ?? '-');
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

await withPreview(async (url) => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const backend of ['webgpu', 'webgl2']) {
      if (backend === 'webgl2' && process.argv.includes('--primary')) continue;
      if (mounts) {
        for (const { id } of courses)
          await visit(browser, url, backend, 'ff_compact', id, 'midday');
        continue;
      }
      for (const car of VEHICLE_PRESET_ORDER) {
        for (const time of ['midday', 'late_night'])
          await visit(browser, url, backend, car, time === 'midday' ? 'gp' : 'north', time);
        if (subset) break;
      }
    }
  } finally {
    await browser.close();
  }
}, true);
