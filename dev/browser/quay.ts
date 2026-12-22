import { checkChrome } from './quality-run';
import { SETTINGS_KEY } from '../../src/settings-store';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';
import { approaches } from './quay-observer';
import { captureBuild } from '../art/record';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const before = process.argv.includes('--before');
const reference = process.env.REDLINE_QUAY_PEDALS;
if (reference) assert(before, 'Only replay the pedal on the open shore');
const build = captureBuild();
const states = new Map<string, object>();
await checkChrome('quay', async (page, url, backend, path) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  // The accelerated 50 ms replay is not a signal to reduce resolution.
  const settings = { ...DEFAULT_SETTINGS, graphics: 'quality' };
  await page.addInitScript(
    ({ key, settings }) => localStorage.setItem(key, JSON.stringify(settings)),
    { key: SETTINGS_KEY, settings },
  );
  const views = [];
  for (const scene of approaches) {
    const dial = scene.id.startsWith('dial-');
    if (dial !== process.argv.includes('--clocks')) continue;
    const road = scene.id.startsWith('stripe-');
    if (road !== process.argv.includes('--stripes')) continue;
    if (scene.id.startsWith('mirror') !== process.argv.includes('--mirrors')) continue;
    const hall = scene.id.startsWith('station') || scene.id.startsWith('museum');
    if (hall !== process.argv.includes('--halls')) continue;
    if (process.argv.includes('--clubs') && !['lamps', 'club'].includes(scene.id)) continue;
    if (process.argv.includes('--arch') && !scene.id.startsWith('arch')) continue;
    await page.goto(url + '?site=' + scene.id);
    await page.locator('.title-drive').evaluate((el: HTMLButtonElement) => el.click());
    await page.locator('.hud-speed').waitFor();
    await page.evaluate(() => document.fonts.ready);
    if (reference) {
      const recorded = JSON.parse(readFileSync(join(reference, backend + '.json'), 'utf8'));
      const view = recorded.views.find((v: { scene: { id: string } }) => v.scene.id === scene.id);
      assert.deepEqual(view.scene, scene);
      assert.equal(view.pedal.length, view.frames.at(-1).state.tick);
      await page.evaluate((pedal: number[]) => {
        window.quayPedal = pedal;
      }, view.pedal);
    }
    const frames = [];
    let pedal: number[] | undefined;
    let frame = 0;
    const arch = scene.id.startsWith('arch');
    const input = dial ? '' : 'W';
    const marks = dial
      ? [48, 64]
      : scene.id === 'river' || scene.id.startsWith('mirror')
        ? [12, 48, 71, 90]
        : [12, 54, 81, 96, 110, 131];
    for (const mark of marks) {
      while (frame < mark - 1) {
        const count = Math.min(mark - frame - 1, 10);
        await page.evaluate(([n, key]) => window.replayKeys(Array(n).fill(key)), [
          count,
          input,
        ] as const);
        frame += count;
      }
      await page.waitForTimeout(90);
      const {
        backend: actual,
        calls,
        raw,
        trajectory,
        ...state
      } = await page.evaluate(async (key) => {
        window.replayKeys([key]);
        const { inputs: raw, trajectory, camera, vehicle } = await window.artTrace();
        return { ...window.quay(), raw, trajectory, camera, car: vehicle.presetId };
      }, input);
      frame++;
      const sequence = Buffer.from(raw, 'base64');
      assert.equal(sequence.length, 9 * 8 * state.tick);
      if (!dial && !road && !hall && !scene.id.startsWith('mirror') && frame === marks.at(-1))
        pedal = Array.from({ length: state.tick }, (_, i) => sequence.readDoubleLE(i * 72));
      const recorded = {
        ...state,
        input: createHash('sha256').update(sequence).digest('hex'),
        trajectory: Buffer.from(trajectory).toString('hex'),
      };
      const key = scene.id + '-' + frame;
      assert(actual.includes(backend) && calls > 0 && calls <= 100);
      if (backend === 'WebGPU') states.set(key, recorded);
      else assert.deepEqual(recorded, states.get(key));
      await page.waitForTimeout(130);
      const label = dial ? await page.locator('.hud-street time').innerText() : undefined;
      const png = await page.screenshot({ path: path + '-' + key + '.png' });
      frames.push({
        label,
        frame,
        calls,
        actual,
        state: recorded,
        png: createHash('sha256').update(png).digest('hex'),
      });
    }
    const last = frames.at(-1)!.state;
    console.log(backend, scene.id, last.tick, last.first, last.speed, frames.at(-1)!.calls);
    if (!before) assert(arch || road || dial ? !last.first : last.first > 0, scene.id);
    const light =
      scene.id === 'mirror-station' || scene.id === 'mirror-night'
        ? await page.evaluate(() => window.quayLight())
        : undefined;
    if (light) console.log(scene.id, JSON.stringify(light));
    views.push({ scene, frames, light, pedal });
  }
  writeFileSync(
    path + '.json',
    JSON.stringify({
      build,
      settings,
      seed: 20261219,
      chrome: page.context().browser()?.version(),
      views,
    }),
  );
});
