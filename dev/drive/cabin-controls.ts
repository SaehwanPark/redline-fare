import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import type { CitySimulation } from '../../src/core';
import { VIEW_KEY } from '../../src/view-store';
import { capture, lab } from './lab';
import { freezeCity, launch, positionCabin } from './cabin-tests';
import { courseProbe } from './map-circuit-probe';
import { inspect, intersect } from './regions';

declare global {
  interface Window {
    cabinCity: CitySimulation;
  }
}
const quick = process.argv.includes('--quick');
const phase = '60b/' + (quick ? 'toggles-preview' : 'toggles');
const path = 'artifacts/drive/' + phase;
mkdirSync(path, { recursive: true });
const rows = [];
const site = await lab([
  courseProbe,
  freezeCity,
  {
    name: 'passenger-fixture',
    enforce: 'pre',
    transform(src, id) {
      if (id.endsWith('/src/main.ts'))
        return src.replace('const npcs = title ?', 'window.cabinCity=citySim;const npcs = title ?');
    },
  },
]);
try {
  for (const gl of quick ? [false] : [false, true])
    for (const city of [true, false]) {
      const en = gl !== city;
      const page = await site.open(gl, en);
      try {
        await launch(page, city ? 'city' : 'gp', 'ff_compact');
        if (city) {
          await page.evaluate(() => {
            const city = window.cabinCity;
            const a = city.roadGraph.curbAnchors[0]!;
            // One stationary fixture, eighteen metres before the first pickup.
            city.reset(71);
            city.setAutoCycleTime(false);
            city.sim.teleportToPose(
              a.pos.x - 18 * a.dirX,
              a.pos.z - 18 * a.dirZ,
              Math.atan2(-a.dirX, -a.dirZ),
            );
            if (
              !city.spawnCall({
                tier: 'standard_vip',
                pickupAnchorId: a.id,
                dropoffAnchorId: city.roadGraph.curbAnchors[17]!.id,
                autoAccept: true,
              })
            )
              throw Error('Missing offer');
            const pose = city.sim.getPoseRevision();
            for (let j = 0; j < 6; j++)
              window.driveStep({
                throttle: 0,
                steer: 0,
                brake: 0,
                handbrake: 0,
                mouseSteerNorm: 0,
                freelookYaw: 0,
                freelookPitch: 0,
                isDigitalSteer: true,
                gearShiftRequest: 0,
              });
            if (city.sim.getPoseRevision() !== pose || city.dispatch.getPhase() !== 'to_pickup')
              throw Error('Unexpected transition');
            window.driveHooks.draw(false);
          });
          await page.locator('.hud-ride-stage').waitFor();
          assert.match(await page.locator('.hud-ride-stage').innerText(), en ? /Pick up/ : /승차/);
        } else {
          await page.evaluate(() => {
            const h = window.driveHooks,
              v = h.sim.getSnapshot(),
              { clock, pilot } = window.courseProbe;
            const field = [{ state: v, loc: clock.loc, spec: h.sim.getPreset() }];
            for (let i = 0; i < 2020; i++) window.driveStep(pilot.drive(field, 0));
            h.draw(false);
          });
          await page.locator('.corner-call').waitFor();
        }
        for (const width of quick ? [800] : [800, 1440, 1920])
          for (const night of quick ? [false] : [false, true]) {
            await positionCabin(page, width, night);
            const checks = city ? ['', 'i', 'i'] : ['', 'i', 'n', 'i', 'n'];
            let meter = true,
              guide = true;
            for (const [index, key] of checks.entries()) {
              if (key) await page.keyboard.press(key);
              if (key === 'i') meter = !meter;
              if (key === 'n') guide = !guide;
              await page.locator('.meter-digits').waitFor({ state: meter ? 'visible' : 'hidden' });
              if (!city)
                await page.locator('.corner-call').waitFor({ state: guide ? 'visible' : 'hidden' });
              if (index === checks.length - 1) break;
              const stem = [
                city ? 'pickup' : 'corner',
                gl ? 'gl' : 'gpu',
                width,
                night ? 'night' : 'day',
                index,
              ].join('-');
              const sample = await capture(page, phase, stem, [
                '.meter-digits',
                '.hud-ride-card,.corner-call',
                '.hud-ride-hint',
                '.meter-status',
                '.route-map',
                '.view-notice',
              ]);
              const check = await page.evaluate(
                ({ city, k }) => {
                  const r = window.driveHooks.renderer;
                  const cam = r['cameraRig'].camera;
                  const height = innerWidth / cam.aspect;
                  const c = r.view.cabin!;
                  if (!c.group.visible) throw Error('Interior not visible');
                  const reading = {
                    height,
                    gear: c.dials.gear,
                    speed: c.dials.speed,
                    saved: JSON.parse(localStorage.getItem(k) ?? '{}').hideMeter === true,
                  };
                  if (!city) return { ...reading, pin: null };
                  const marker = r['cityOverlays']!['curb'],
                    sign = marker['sign'];
                  if (
                    !sign.visible ||
                    !marker['pad'].visible ||
                    sign.material.map !== marker['pickup']
                  )
                    throw Error('Pickup cue');
                  const v = sign
                    .getWorldPosition(sign.position.clone())
                    .applyMatrix4(cam.matrixWorldInverse);
                  const scale = (height * 0.5 * cam.projectionMatrix.elements[5]!) / -v.z;
                  const size = scale * sign.scale.x;
                  const left = innerWidth / 2 + v.x * scale - sign.center.x * size;
                  const top = height / 2 - v.y * scale - (1 - sign.center.y) * size;
                  return {
                    ...reading,
                    pin: {
                      left,
                      top,
                      right: left + size,
                      bottom: top + size,
                      query: 'pickup',
                      text: '',
                    },
                  };
                },
                { city, k: VIEW_KEY },
              );
              const { pixels } = inspect(path, stem);
              const own = sample.boxes[0]!;
              assert.equal(check.saved, !meter);
              assert.equal(own.right > own.left, meter);
              assert(
                Math.abs(
                  check.height -
                    (meter
                      ? await page
                          .locator('.drive-meter')
                          .evaluate((e) => e.getBoundingClientRect().top)
                      : sample.height),
                ) < 1,
              );
              const cue = sample.boxes[1];
              assert.equal(!!cue, guide);
              if (cue && !city) assert.equal(pixels(cue).player, 0, stem);
              const pin = check.pin;
              const hidden = pin ? pixels(pin).player : 0;
              if (pin) {
                console.log(stem, pin.left.toFixed(), pin.top.toFixed(), hidden);
                assert(
                  pin.left >= 0 &&
                    pin.right <= sample.width &&
                    pin.top >= 0 &&
                    pin.bottom <= check.height,
                  stem,
                );
                assert.equal(hidden, 0, stem);
                for (const box of sample.boxes)
                  if (box && box.right > box.left)
                    assert(!intersect(pin, box), stem + ' ' + box.query);
              }
              rows.push({ stem, city, meter, guide, sample, check, hidden });
            }
          }
        await page.keyboard.press('i');
        await page.reload();
        await page.locator('.title-links button:first-child').click();
        await page.locator('.settings-tabs button').nth(1).click();
        const box = page.locator('input[name="driving-meter"]');
        assert(!(await box.isChecked()));
        await box.check();
        assert.equal(
          await page.evaluate((k) => !!JSON.parse(localStorage.getItem(k)!).hideMeter, VIEW_KEY),
          false,
        );
      } finally {
        await page.close();
      }
    }
  writeFileSync(path + '.json.gz', gzipSync(JSON.stringify(rows)));
  console.log(rows.length, 'pickup and guide states');
} finally {
  await site.close();
}
