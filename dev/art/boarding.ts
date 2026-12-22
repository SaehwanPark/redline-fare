import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {} from './light-probe';
import type {} from '../browser/streets-observer';

async function loadMaps(page: Page, key: string, folder: string) {
  const samples = ['6feea3db7415', 'ddd92a38bf6b'].map((suffix) =>
    readFileSync(join(folder, 'hall-' + suffix + '.png')).toString('base64'),
  );
  const cpu = process.env.REDLINE_HALL_CPU === '1';
  const digests = await page.evaluate((data) => window.prepareHall(data), { samples, cpu });
  writeFileSync(key + '-maps.json', JSON.stringify(digests));
}

// Only in a separate diagnostic build. Capture both independently measured
// textures twice, then restore the original before advancing one tick.
async function compareMaps(page: Page, key: string) {
  try {
    for (const [pass, map] of [1, 2, 1, 2].entries()) {
      await page.evaluate((id) => window.drawHall(id), map);
      await page.screenshot({ path: key + '-map-' + pass + '.png' });
    }
  } finally {
    await page.evaluate(() => window.drawHall(0));
  }
  await page.screenshot({ path: key + '-map-reset.png' });
}

export async function boarding(page: Page, base: string) {
  const samples = [];
  const curves = [];
  const compare = process.env.REDLINE_BRAKE_STILLS === '1';
  const controls = process.env.REDLINE_HALL_CONTROLS;
  const selection = process.env.REDLINE_HALL_PAIR;
  if (selection) {
    assert(controls && !compare && /^[12]{2}$/.test(selection));
    assert.notEqual(process.env.REDLINE_HALL_CPU, '1');
    assert(/-web(gpu|gl2)$/.test(base));
    const index = Number(selection[base.endsWith('-webgpu') ? 0 : 1]);
    const generated = await page.evaluate(() => window.readHall());
    writeFileSync(base + '-native.png', Buffer.from(generated, 'base64'));
    await loadMaps(page, base, controls);
    await page.evaluate((id) => window.drawHall(id), index);
  }
  let aligning = false,
    boarded = false;
  for (let step = 0; step <= 450; step++) {
    // replayKeys can advance a second of simulated time before a 33 ms
    // DOM refresh. Let that interval expire before the two mid-approach
    // stills. Phase transitions must still refresh without a wait.
    const approach = step === 66 || step === 100;
    const still = compare && [124, 142, 160, 182, 196, 218].includes(step);
    if (approach || still) await page.waitForTimeout(50);
    const state = await page.evaluate((advance) => {
      if (advance) window.replayKeys(['']);
      const v = window.readStreetView();
      return {
        phase: v.phase,
        tick: v.tick,
        x: v.x,
        z: v.z,
        speed: v.speedKmh,
        displayed: Number(document.querySelector('.hud-speed')?.textContent),
        calls: v.calls,
        collisions: v.impacts,
      };
    }, step > 0);
    assert(state.calls > 0 && state.calls <= 100 && !state.collisions);
    const entering = state.phase === 'pickup_stop';
    const leaving = state.phase === 'to_dropoff';
    if (entering) assert(Math.abs(state.displayed - state.speed) < 3.51);
    if (step === 0 || approach || (entering && !aligning) || leaving) {
      assert.equal(state.displayed, Math.round(state.speed));
      const light = await page.evaluate(() => window.artLights());
      if (!step) assert(light.human && light.human.changed >= 150);
      if (leaving) assert(!light.human);
      const key = base + '-boarding-' + state.tick;
      await page.screenshot({ path: key + '.png' });
      if (controls && !selection) {
        if (!step) await loadMaps(page, key, controls);
        await compareMaps(page, key);
      }
      if (state.tick === Number(process.env.REDLINE_PICKUP_PIXELS)) {
        const measurements = await page.evaluate((tick) => window.pickupPixels(tick), state.tick);
        assert.equal(await page.evaluate(() => window.readStreetView().tick), state.tick);
        writeFileSync(key + '-points.json', JSON.stringify(measurements));
      }
      if (process.env.REDLINE_BOARDING_LAYERS === '1') {
        const layers = await page.evaluate(() => window.artLights(true).layers);
        assert(layers);
        for (const [part, image] of Object.entries(layers))
          writeFileSync(key + '-' + part + '.png', Buffer.from(image, 'base64'));
      }
      samples.push({ state, light });
    }
    if (compare) {
      curves.push(state);
      if (still && !leaving && !(entering && !aligning)) {
        assert.equal(state.displayed, Math.round(state.speed));
        await page.screenshot({ path: base + '-boarding-' + state.tick + '.png' });
      }
    }
    if (entering) aligning = true;
    if (leaving) {
      boarded = true;
      break;
    }
  }
  assert(aligning && boarded, 'Pickup must finish');
  if (compare) {
    const tape = await page.evaluate(async () => (await window.artTrace()).inputs);
    const inputs = Buffer.from(tape, 'base64');
    const throughRelease = inputs.subarray(0, 730 * 72);
    assert.equal(throughRelease.length, 730 * 72);
    const input = createHash('sha256').update(throughRelease).digest('hex');
    writeFileSync(base + '.braking.json', JSON.stringify({ input, curves }));
  }
  if (process.env.REDLINE_BOARDING_TEXTURE === '1') {
    const png = await page.evaluate(() => window.readHall());
    writeFileSync(base + '-hall.png', Buffer.from(png, 'base64'));
  }
  if (selection) {
    await page.evaluate(() => window.drawHall(0));
    const restored = await page.evaluate(() => window.readHall());
    assert.deepEqual(Buffer.from(restored, 'base64'), readFileSync(base + '-native.png'));
  }
  writeFileSync(base + '.boarding.json', JSON.stringify(samples));
}
