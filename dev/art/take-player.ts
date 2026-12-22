import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { courses } from '../../src/shared/circuit/setup';
import { graphicsError } from '../browser/graphics-errors';
import { installClock } from '../browser/keyboard';
import { useLicense } from '../browser/licensed';
import { installCurbClock } from './curb-ride';
import { servedFiles } from './served';
import { holdCircuit, installReplay } from './zip-driver';
import { prepareAudio } from './take-audio';
import { exposeFrame } from './take-frame';
import type { makeTake } from './takes';
import type { zipSite } from './zip-site';

type Archive = ReturnType<typeof zipSite>;
type Reel = Awaited<ReturnType<typeof makeTake>>;

export async function player(page: Page, url: string, archive: Archive, take: Reel, gl: boolean) {
  const { entry, manifest, observe } = archive;
  const { view, track, time } = take.scenario;
  const collect = servedFiles(page, url, manifest);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
  });
  if (gl)
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  // Keep the keyboard clock and HUD clock in one initialization script.
  await page.addInitScript(installReplay, view ?? null);
  if (view) {
    await useLicense(page);
    await page.addInitScript({
      content:
        '(' + installClock.toString() + ')(1000/60);(' + installCurbClock.toString() + ')();',
    });
  }
  const done = await observe(page, url, !!view, true);
  await page.goto(url);
  if (view) {
    await page.locator('.title-drive').evaluate((button: HTMLButtonElement) => button.click());
    await page.locator('.hud-speed').waitFor({ state: 'attached' });
  } else {
    await page.click('.title-track');
    await page
      .locator('.ct-routes button')
      .nth(courses.findIndex((c) => c.id === track))
      .click();
    await page.locator('.ct-selects select').first().selectOption('ff_compact');
    await page.locator('.ct-selects select').last().selectOption(time!);
    await page.evaluate(holdCircuit);
    await page.locator('.ct-go').evaluate((button: HTMLButtonElement) => button.click());
    await page.locator('.ct-live').waitFor({ state: 'attached' });
    await page.mouse.move(0, 0);
  }
  await page.evaluate(() => document.fonts.ready);
  const baselineStop = take.id === 'old-city' && manifest.version === '1.26.0';
  await page.evaluate(({ data, contact }) => window.zipReplay.load(data, contact), {
    data: take.data.toString('base64'),
    contact: baselineStop || take.id === 'rail',
  });
  if (view) await page.evaluate(() => window.replayKeys(['']));
  assert(
    await page.evaluate(() => !!window.filmAudio && !!(window.zipRenderer ?? window.zipSession)),
  );
  await done();

  // Do not replay an arbitrary camera transform. Integrate the complete
  // approach and re-establish the chase history before recording.
  const lead = view ? (take.from - 6) / 2 - 1 : 60;
  if (!view) {
    await page.evaluate(
      (until) => {
        const { renderer, sim } = window.zipSession!;
        window.zipReplay.advanceCircuit(until);
        renderer.resetVisuals(sim.getSnapshot());
      },
      take.from - 2 * (lead + 1),
    );
  }
  await page.evaluate(prepareAudio, { frames: take.frames, lead });
  for (let frame = -lead; frame < 0; frame++)
    await page.evaluate(exposeFrame, { frame, from: take.from });
  await page.evaluate(async () => {
    await (window.zipRenderer ?? window.zipSession!.renderer).afterSubmission();
  });

  return {
    frame: async (frame: number) => {
      // Three counts submissions inside one native RAF. The parked circuit
      // loop may otherwise report several exposures as a single frame.
      if (!view) await page.evaluate(() => new Promise(requestAnimationFrame));
      const result = await page.evaluate(exposeFrame, { frame, from: take.from });
      assert.equal(result.tick, take.from + frame * 2);
      assert.equal(result.scale, 1);
      assert(result.calls > 0 && result.calls <= 100, JSON.stringify([result.tick, result.calls]));
      assert(result.backend.toLowerCase().endsWith(gl ? 'webgl2' : 'webgpu'));
      return result;
    },
    finish: async () => {
      const end = await page.evaluate(() => window.zipReplay.read());
      assert.equal(end.vehicle.tick, take.last);
      const sound = await page.evaluate(() => window.buses.render());
      const receipt = await collect();
      assert(receipt.files[entry]);
      return { sound, receipt, errors, trajectory: Buffer.from(end.trajectory).toString('hex') };
    },
  };
}
