import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { writeFileSync } from 'node:fs';
import type {} from './light-probe';
import type {} from '../browser/streets-observer';

export async function boarding(page: Page, base: string) {
  const samples = [];
  const curves = [];
  const compare = process.env.REDLINE_BRAKE_STILLS === '1';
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
  writeFileSync(base + '.boarding.json', JSON.stringify(samples));
}
