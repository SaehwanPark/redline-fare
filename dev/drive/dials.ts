import { clickDrive } from '../browser/start-shift';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { lab, capture } from './lab';
import { useLicense } from '../browser/licensed';
import { measureDigits } from './old-dials';
import { intersect, inspect } from './regions';
import baseline from '../../docs/data/drive/53a/baseline.json';
const site = await lab([
  {
    name: 'instrument-source',
    enforce: 'pre',
    transform(src, id) {
      if (id.endsWith('/src/hud/DriveMeter.tsx'))
        return src.replace(
          'const t = textFor(language);',
          'v={...v,...window.driveReading}; const t = textFor(language);',
        );
    },
  },
]);
const rows = [];
const frames = [];
const subdir = process.argv.find((v) => v.startsWith('--folder='))?.slice(9) ?? '53a';
const folder = 'artifacts/drive/' + subdir;
mkdirSync(folder, { recursive: true });
try {
  for (const gl of [false, true]) {
    for (const scene of ['city', 'practice', 'circuit', 'mountain']) {
      if (process.argv.includes('--quick') && gl) continue;
      for (const night of [false, true]) {
        if (process.argv.includes('--quick') && night) continue;
        const en = gl !== night;
        const t = night ? 'late_night' : 'midday';
        const page = await site.open(gl, en, 800, { scheme: 'mouse_steer' });
        const url = page.url();
        if (scene === 'city') {
          await useLicense(page);
          await page.goto(url + '?seed=71');
          await clickDrive(page);
          await page.waitForFunction(() => !!window.driveCity);
          await page.evaluate((t) => window.driveCity!.time(t), t);
        } else if (scene === 'practice') {
          await page.goto(url + '?center=practice&subject=free&skip=1');
        } else {
          await page.keyboard.press(scene === 'mountain' ? 'h' : 'c');
          await page.locator('select:has(option[value=late_night])').selectOption(t);
          await page.locator(scene === 'mountain' ? '.mp-go' : '.ct-go').click();
        }
        await page.locator('.meter-digits').waitFor();
        await page.evaluate((t) => {
          const { renderer, sim } = window.driveHooks;
          renderer.circuitTime = t as 'midday' | 'late_night';
          // Sample steady lighting immediately after leaving the sunset title.
          renderer['lightStage'] = undefined;
          if (!window.driveCity) {
            window.driveStep({
              throttle: 1,
              brake: 0,
              steer: 0,
              handbrake: 0,
              mouseSteerNorm: 0,
              freelookYaw: 0,
              freelookPitch: 0,
              isDigitalSteer: true,
              gearShiftRequest: 0,
            });
            Object.assign(sim.getSnapshot(), { penalty: 'wall', penaltyTicks: 180 });
          }
        }, t);
        const name = scene + (gl ? '-gl' : '-gpu');
        for (const width of [800, 1440, 1920]) {
          await page.setViewportSize({
            width,
            height: width === 800 ? 500 : width === 1440 ? 900 : 1080,
          });
          const metric = await measureDigits(page, '.meter-digits');
          if (width === 1440)
            assert(
              metric.height >= baseline.find((x) => x.name === name)!.height * 1.2,
              JSON.stringify(metric),
            );
          const hood = (scene === 'circuit' || scene === 'mountain') && (width === 1440 || night);
          for (const [speed, gear] of [
            [0, -1],
            [99, 0],
            [100, 4],
            [400, 1],
          ] as const) {
            const bounds = await page.evaluate(
              ({ speed, gear, hood }) => {
                window.driveHooks.renderer.hoodView = hood;
                window.driveReading = {
                  speedKmh: speed,
                  gear,
                  engineRpm: 6900,
                  maxRpm: 8000,
                  track:
                    speed === 400 ? { cylinders: 0, electric: { motorRpm: 14600 } } : undefined,
                };
                window.driveHooks.draw(false);
                const el = document.querySelector('.meter-digits')!;
                const unit = document.querySelector('.hud-unit')!;
                const range = document.createRange();
                range.selectNodeContents(unit);
                if (range.getClientRects().length !== 1) throw Error('Broken unit');
                range.selectNodeContents(el);
                const r = range.getBoundingClientRect();
                return {
                  speed: el.textContent,
                  gear: document.querySelector('.hud-gear')!.textContent,
                  rpm: document.querySelector('.meter-rpm')!.textContent,
                  center: (r.left + r.right) / 2,
                  top: r.top,
                  bottom: r.bottom,
                };
              },
              { speed, gear, hood },
            );
            assert.equal(bounds.speed, String(speed));
            assert.equal(
              bounds.gear,
              gear === -1 ? 'R' : gear === 0 ? 'N' : gear === 4 ? '4' : 'D',
            );
            assert.equal(bounds.rpm, speed === 400 ? '14600 EV RPM' : '6900 RPM');
            assert(Math.abs(bounds.center - width / 2) <= width * 0.05, JSON.stringify(bounds));
            rows.push({ name, t, width, hood, ...metric, ...bounds });
            if (speed !== 400) continue;
            const file = [name, t, width].join('-');
            const data = await capture(page, subdir, file, [
              '.meter-digits',
              '.hud-gear',
              '.meter-power',
              '.meter-status',
              '.hud-steering',
              '.hud-map,.ct-mini,.dc footer>.dc-card',
              '.hud-call-card,.hud-ride-card',
              '.hud-ride-hint,.mp-tip,.ct-hint',
              '.ct-clock,.dc-guide,.mp-route',
            ]);
            const { pixels } = inspect(folder, file);
            const digit = data.boxes[0]!;
            const visible = pixels();
            assert(visible.player > 100, file + ' missing player');
            const overlap = pixels(digit);
            assert.deepEqual(overlap, { player: 0, ai: 0 }, file);
            assert.equal(data.backend, gl ? 'WebGPU→WebGL2' : 'WebGPU');
            const screen = await page.evaluate(() => {
              const c = window.driveHooks.renderer.getDomElement();
              const meter = document.querySelector('.drive-meter')!.getBoundingClientRect();
              return { w: c.width, h: c.height, top: meter.top };
            });
            assert.equal(screen.w, width);
            assert.equal(screen.h, data.height);
            assert(digit.top >= screen.top - 1);
            frames.push({ file, visible, overlap, ...data });
            for (const box of data.boxes.slice(1))
              if (box) assert(!intersect(digit, box), file + ' · ' + box.query);
            assert(data.calls <= 100);
            console.log(file, metric.height.toFixed(2), data.calls);
          }
        }
        await page.close();
      }
    }
  }
  const suffix = process.argv.includes('--quick') ? '-quick' : '';
  assert.equal(rows.length, suffix ? 48 : 192);
  assert.equal(frames.length, suffix ? 12 : 48);
  writeFileSync(folder + '/digits' + suffix + '.json', JSON.stringify({ rows, frames }));
} finally {
  await site.close();
}
