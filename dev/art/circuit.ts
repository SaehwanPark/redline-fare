import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withPreview } from '../circuit/preview';
import type {} from '../circuit/film-probe';
import { courses } from '../../src/shared/circuit/setup';
import { SETTINGS_KEY } from '../../src/settings-store';
import { record } from './record';

const standard = [
  ['S1', 'gp', 5050],
  ['S2', 'gp', 2270],
  ['S3', 'north', 19000],
  ['S4', 'north', 12012],
  ['S5', 'north', 11000],
  ['S6', 'south', 5365],
] as const;
const sites = [
  ['south-stand', 'south', 7640],
  ['south-bales', 'south', 5650],
  ['south-bridge', 'south', 6135],
  ['north-meadow', 'north', 18385],
  ['north-rise', 'north', 13365],
  ['gp-box', 'gp', 110],
] as const;
const shots = process.argv.includes('--sites') ? sites : standard;
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/current';
mkdirSync(dir, { recursive: true });
const floor = process.argv.includes('--floor');
const car = process.env.REDLINE_CAR ?? 'ff_compact';
const viewport = { width: 1280, height: 720 };
await withPreview(async (url) => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const backend of ['WebGPU', 'WebGL2']) {
      if (backend === 'WebGL2' && process.argv.includes('--primary')) continue;
      for (const [id, track, s] of shots) {
        if (process.argv.slice(2).some((a) => a.startsWith('S')) && !process.argv.includes(id))
          continue;
        const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('console', (m) => {
          if (m.type() === 'error' || /shader error|validation error/i.test(m.text()))
            errors.push(m.text());
        });
        try {
          await page.addInitScript(
            ({ backend, floor, key }) => {
              if (backend === 'WebGL2')
                Object.defineProperty(navigator, 'gpu', { value: undefined });
              if (floor) localStorage.setItem(key, JSON.stringify({ graphics: 'performance' }));
            },
            { backend, floor, key: SETTINGS_KEY },
          );
          const time = id === 'S5' ? 'late_night' : 'midday',
            lap = id === 'S5' ? 2 : 1;
          await page.goto(url + '?art' + (process.argv.includes('--mesh') ? '&mesh' : ''));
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
          const start = await page.evaluate(
            ({ s, lap }) => window.circuitFootage.prepare(lap, s, 60),
            { s, lap },
          );
          await page.waitForTimeout(120);
          const result = await page.evaluate(() => window.circuitFootage.next());
          assert.equal(start.car, car);
          assert.equal(result.lap, lap);
          assert.equal(result.ghost, lap === 2);
          assert(result.backend.includes(backend));
          assert(result.calls > 0 && result.calls <= 100);
          assert.equal(result.scale, floor ? 0.8 : 1);
          const base = join(dir, id + '-' + backend.toLowerCase() + (floor ? '-80' : ''));
          await page.waitForTimeout(180);
          await page.screenshot({ path: base + '.png' });
          await record(page, base, 'public/circuits/' + track + '.json', {
            id,
            track,
            s,
            time,
            seed: 71,
            backend: result.backend,
            scale: result.scale,
            lap,
            ghost: result.ghost,
          });
          writeFileSync(base + '.json', JSON.stringify({ start, result }));
          console.log(id, backend, result.tick, result.s, result.calls);
          assert.deepEqual(errors, []);
        } finally {
          await page.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
}, true);
