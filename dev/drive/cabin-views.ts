import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import type { Page } from 'playwright';
import { lab } from './lab';
import { passProbe } from './pass-probe';
import { courseProbe } from './map-circuit-probe';
import { freezeCity, launch, positionCabin, measure, type Stage } from './cabin-tests';
import type { RawInputFrame } from '../../src/shared/types';

const quick = process.argv.includes('--quick');
const steps = ['run', 'brake', 'turn', 'impact', 'reset'] as const;
const phase = process.argv.includes('--fleet') ? '60b' : '60a';
const folder = phase + '/' + (quick ? 'pilot' : 'views');
const dir = 'artifacts/drive/' + folder;
mkdirSync(dir, { recursive: true });
const rows: object[] = [];
const records = new Map<string, unknown>();
const site = await lab([courseProbe, passProbe, freezeCity]);
async function advance(page: Page, route: Stage, event: (typeof steps)[number]) {
  if (event === 'reset') await page.keyboard.press('r');
  return page.evaluate(
    ({ route, event }) => {
      const h = window.driveHooks,
        v = h.sim.getSnapshot(),
        initial = v.tick;
      const control =
        route === 'gp'
          ? window.courseProbe
          : route === 'mountain'
            ? { pilot: window.passPilot, clock: window.passRun.clock }
            : undefined;
      const field = control ? [{ spec: h.sim.getPreset(), loc: control.clock.loc, state: v }] : [];
      const raw: RawInputFrame = {
        throttle: 1,
        brake: 0,
        steer: 0,
        handbrake: 0,
        mouseSteerNorm: 0,
        freelookYaw: 0,
        freelookPitch: 0,
        isDigitalSteer: false,
        gearShiftRequest: 0,
      };
      let i = 0;
      const observe = {
        hit() {
          return Math.max(v.impact.wall, v.impact.fixture, v.impact.vehicle);
        },
        attitude() {
          const q = v.rotation;
          return 2 * (q.w * q.x - q.y * q.z);
        },
      };
      switch (event) {
        case 'run':
          while (
            i++ < 4500 &&
            (route === 'city'
              ? v.speedKmh < 50
              : route === 'gp'
                ? v.tick < 1050
                : v.tick < 440 || Math.abs(observe.attitude()) < 0.024 || v.speedKmh < 64)
          )
            window.driveStep(control ? control.pilot.drive(field, 0) : raw);
          break;
        case 'brake':
          raw.throttle = 0;
          raw.brake = 1;
          for (i = 0; i < 39; i++) window.driveStep(raw);
          break;
        case 'turn':
          raw.steer = route === 'mountain' ? 1 : -1;
          for (i = 0; i < 42; i++) window.driveStep(raw);
          break;
        case 'impact':
          // Leave the tangent on the outside of the current lane. Sample the
          // impulse tick itself, before a subsequent step clears the counters.
          while (i++ < 2600 && observe.hit() <= 220) window.driveStep(raw);
          break;
      }
      h.renderer.resetVisuals(v);
      h.draw(false);
      return {
        initial,
        tick: v.tick,
        speed: v.speedKmh,
        steer: v.steeringAngleRad,
        grade: observe.attitude(),
        hit: observe.hit(),
        position: { ...v.position },
        rotation: { ...v.rotation },
        event,
        route,
        steps: i,
      };
    },
    { route, event },
  );
}
try {
  for (const gl of [false, true]) {
    if (gl && quick) continue;
    for (const route of ['city', 'gp', 'mountain'] as const)
      for (const car of route === 'city'
        ? (['ff_compact'] as const)
        : (['ff_compact', 'gc8'] as const)) {
        const key = route + '-' + car;
        const en = (car === 'gc8') !== gl;
        const page = await site.open(gl, en);
        try {
          await launch(page, route, car);
          let speed = 0;
          for (const event of steps) {
            const state = await advance(page, route, event);
            const marker = key + '-' + event;
            console.log(
              marker,
              state.tick,
              state.speed.toFixed(1),
              state.steer.toFixed(3),
              state.grade.toFixed(3),
              state.hit.toFixed(1),
            );
            if (gl) assert.deepEqual(state, records.get(marker));
            else records.set(marker, state);
            if (!quick) {
              if (event === 'run' && route === 'mountain') assert(Math.abs(state.grade) >= 0.024);
              if (event === 'brake') assert(state.speed < speed - 2);
              if (event === 'turn') assert(Math.abs(state.steer) > 0.048);
              if (event === 'impact') assert(state.hit > 220);
              if (event === 'reset') assert(Math.abs(state.speed) < 1);
            }
            speed = state.speed;
            if (process.argv.includes('--steps')) continue;
            for (const width of quick ? [800] : [800, 1440, 1920]) {
              for (const night of quick ? [false] : [false, true]) {
                const modes =
                  event === 'run' && !quick
                    ? (['chase', 'hood', 'cockpit'] as const)
                    : (['cockpit'] as const);
                for (const mode of modes) {
                  const fov = event === 'turn' ? 78 : event === 'brake' ? 54 : 64;
                  const stem = [
                    marker,
                    gl ? 'gl' : 'gpu',
                    width,
                    night ? 'night' : 'day',
                    mode,
                  ].join('-');
                  await positionCabin(page, width, night, mode, fov);
                  const sample = await measure(page, folder, stem);
                  if (mode === 'cockpit') {
                    assert.equal(sample.reading.fov, fov);
                    assert.equal(sample.reading.cabin!.layout.x > 0, car === 'gc8');
                    assert.equal(sample.reading.cabin!.light > 0.9, night, stem);
                  }
                  rows.push({ ...sample, state, en });
                }
              }
            }
          }
        } finally {
          await page.close();
        }
      }
  }
  writeFileSync(
    'artifacts/drive/' + phase + '/' + (quick ? 'pilot' : 'views') + '.json.gz',
    gzipSync(JSON.stringify(rows)),
  );
  console.log('Camera frames', rows.length);
} finally {
  await site.close();
}
