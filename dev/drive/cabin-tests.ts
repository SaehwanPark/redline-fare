import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import type { Plugin } from 'vite';
import { inspect } from './regions';
import { capture } from './lab';
import { clickDrive } from '../browser/start-shift';
import { useLicense } from '../browser/licensed';
import type { CarId } from '../../src/shared/fleet';
import type { DriveView } from '../../src/shared/drive-view';
import { gearSymbols } from '../../src/shared/instrument-values';

export const freezeCity: Plugin = {
  name: 'city-steps',
  enforce: 'pre',
  transform(src, id) {
    if (!id.endsWith('/src/main.ts')) return;
    return src.replace(
      'alpha = sim.loop.advance(frameDtSec, stepPhysics);',
      'window.driveStep = (raw)=>citySim.step(raw,1/120); alpha=1;',
    );
  },
};

export type Stage = 'city' | 'gp' | 'mountain';

export async function launch(page: Page, route: Stage, car: CarId) {
  if (route === 'city') {
    await useLicense(page);
    await page.goto(page.url() + '?seed=71');
    await clickDrive(page);
    await page.waitForFunction(() => !!window.driveCity && !!window.driveStep);
  } else if (route === 'mountain') {
    await page.keyboard.press('h');
    await page.locator('.mp-rule').selectOption('solo');
    await page.locator('.mp-car').selectOption(car);
    await page.locator('.mp-go').click();
    await page.locator('.mp-route').waitFor();
  } else {
    await page.keyboard.press('c');
    await page.locator('.ct-roster button').first().click();
    await page
      .locator('.ct-selects:not(.ct-section) label:first-child select')
      .first()
      .selectOption(car);
    await page.locator('.ct-go').click();
    await page.locator('.ct-clock').waitFor();
  }
  const model = await page.evaluate(() => {
    const p = window.driveHooks.sim.getPreset();
    return p.mountain?.id ?? p.track?.model ?? p.id;
  });
  assert.equal(model, car);
}

export async function positionCabin(
  page: Page,
  width: number,
  night: boolean,
  view: DriveView = 'cockpit',
  fov = 64,
) {
  await page.setViewportSize({ width, height: width === 800 ? 500 : width === 1440 ? 900 : 1080 });
  await page.evaluate(
    async ({ night, view, fov }) => {
      const h = window.driveHooks,
        r = h.renderer;
      const stage = night ? 'late_night' : 'midday';
      window.driveCity?.time(stage);
      r.circuitTime = stage;
      r['lightStage'] = undefined;
      r.resetVisuals(h.sim.getSnapshot());
      await r.view.select(view, fov);
      h.draw(false);
    },
    { night, view, fov },
  );
  await page.waitForFunction(
    (view) => !!window.driveHooks.renderer.view.cabin?.group.visible === (view === 'cockpit'),
    view,
  );
}

export async function measure(page: Page, folder: string, stem: string) {
  const data = await capture(page, folder, stem, [
    '.meter-digits',
    '.meter-rpm',
    '.hud-gear',
    '.corner-call',
    '.route-map',
    '.ct-clock',
    '.mp-route',
    '.hud-call-card',
    '.ct-buttons',
    '.clean-status',
  ]);
  const c = await page.evaluate(() => {
    const h = window.driveHooks,
      r = h.renderer,
      v = h.sim.getSnapshot();
    const cam = r['cameraRig'].camera,
      cabin = r.view.cabin;
    const local = cam.position
      .clone()
      .sub(r['interpPos'])
      .applyQuaternion(r['interpQuat'].clone().invert());
    const { top: roadHeight } = document.querySelector('.drive-meter')!.getBoundingClientRect();
    return {
      roadHeight,
      near: cam.near,
      fov: cam.fov,
      speed: Math.round(Math.abs(v.speedKmh)),
      gear: v.gear,
      rpm: Math.round(v.track?.cylinders === 0 ? v.track.electric!.motorRpm : v.engineRpm),
      electric: v.track?.cylinders === 0,
      steer: v.steeringAngleRad,
      tick: v.tick,
      cabin: cabin?.group.visible
        ? {
            layout: cabin.layout,
            local: local.toArray(),
            wheel: cabin.wheel.rotation.z,
            speed: cabin.dials.speed,
            rpm: cabin.dials.rpm,
            gear: cabin.dials.gear,
            light: cabin.dials.mesh.material.color.r,
            exterior: r['built'].vehicle.root.visible,
          }
        : null,
    };
  });
  const { pixels } = inspect('artifacts/drive/' + folder, stem);
  const center = pixels({
    left: data.width * 0.4,
    right: data.width * 0.6,
    top: c.roadHeight * 0.34,
    bottom: c.roadHeight * 0.55,
    text: '',
    query: 'centre',
  });
  const total = pixels();
  const occlusion = data.boxes.map((b) => (b ? pixels(b) : null));
  for (let i = 0; i < 3; i++) assert.deepEqual(occlusion[i], { player: 0, ai: 0 }, stem);
  assert.equal(data.tick, c.tick);
  assert.equal(c.speed, Number(data.boxes[0]!.text), stem);
  assert.equal(c.rpm, parseInt(data.boxes[1]!.text, 10), stem);
  const letter = c.gear < 0 ? 'R' : !c.gear ? 'N' : c.electric ? 'D' : String(c.gear);
  assert.equal(letter, data.boxes[2]!.text, stem);
  if (data.view === 'cockpit') {
    const seat = c.cabin!;
    assert(
      !seat.exterior && total.player > data.width * c.roadHeight * 0.18,
      stem + ' player area ' + total.player,
    );
    assert.equal(center.player, 0, stem + ' centre');
    const { x, y, z, ratio } = seat.layout;
    for (const [i, n] of [x, y, z].entries()) assert(Math.abs(n - seat.local[i]!) < 1e-5, stem);
    assert.equal(c.near, 0.075);
    assert.equal(seat.speed, c.speed);
    assert.equal(seat.rpm, c.rpm);
    assert.equal(gearSymbols[seat.gear], letter);
    assert.equal(seat.wheel, c.steer * ratio);
  } else {
    assert(!c.cabin);
    assert.equal(c.near, 0.2);
  }
  assert(data.calls <= 100, stem + ' calls ' + data.calls);
  return { stem, ...data, reading: c, total, center, occlusion };
}
