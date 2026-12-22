import { graphicsError } from '../browser/graphics-errors';
import { hold } from './hold';
import { sampleKarussell } from './karussell';
import { inspectDrs } from './drs';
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
// Name, distance and sector boards whose approach shared a sightline
// with a braking marker. Reuse the same camera and driver as S1–S6.
const boards = [
  ['schumacher', 'gp', 2744],
  ['schikane', 'gp', 4455],
  ['gp-s2', 'gp', 1668],
  ['gp-s3', 'gp', 3380],
  ['adenauer', 'north', 4887],
  ['kallenhard', 'north', 6109],
  ['karussell', 'north', 11927],
  ['wippermann', 'north', 13365],
  ['km7', 'north', 6951],
  ['km8', 'north', 7941],
  ['km12', 'north', 11947],
  ['km13', 'north', 12944],
  ['north-s2', 'north', 6894],
  ['north-s3', 'north', 13838],
  ['suedkehre', 'south', 460],
  ['muellenbach', 'south', 3810],
] as const;
const pavement = [
  ['grid', 'gp', 5010],
  ['stripe', 'gp', 5110],
  ['brake', 'gp', 2334],
  ['pines', 'north', 19107],
  ['timber', 'south', 5493],
] as const;
const shots = process.argv.includes('--pavement')
  ? pavement
  : process.argv.includes('--boards')
    ? boards
    : process.argv.includes('--sites')
      ? sites
      : standard;
const selection = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/current';
mkdirSync(dir, { recursive: true });
const hood = process.argv.includes('--hood');
const floor = process.argv.includes('--floor');
const checkDrs = process.argv.includes('--drs');
assert(!(checkDrs && floor), 'DRS keeps the adaptive preset');
const folder = checkDrs ? join(dir, 'drs-1') : dir;
mkdirSync(folder, { recursive: true });
const car = process.env.REDLINE_CAR ?? 'ff_compact';
const viewport = { width: 1280, height: 720 };
await withPreview(async (url) => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const backend of ['WebGPU', 'WebGL2']) {
      if (backend === 'WebGL2' && process.argv.includes('--primary')) continue;
      for (const [id, track, s] of shots) {
        if (selection.length && !selection.includes(id)) continue;
        for (const low of checkDrs ? [false, true] : [false]) {
          const page = await browser.newPage({
            viewport,
            deviceScaleFactor: 1,
            reducedMotion: process.argv.includes('--reduced') ? 'reduce' : 'no-preference',
          });
          const errors: string[] = [];
          page.on('pageerror', (e) => errors.push(e.message));
          page.on('console', (m) => {
            if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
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
            await page.goto(
              url +
                '?art' +
                (checkDrs ? '&coverage' : '') +
                (process.argv.includes('--lights') ? '&lights' : '') +
                (process.argv.includes('--mesh') ? '&mesh' : ''),
            );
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
            if (hood) await page.keyboard.press('v');
            assert.equal(await page.evaluate(() => window.circuitHooks.renderer.hoodView), hood);
            await page.evaluate(() => document.fonts.ready);
            if (low)
              await page.evaluate(() => {
                const { renderer } = window.circuitHooks;
                // Drive the production controller to its floor before the
                // 45-frame warm-up. Never change graphics preset or time.
                for (let i = 0; i < 180; i++)
                  renderer['drs'].update(30, 1 / 60, renderer['renderer']);
              });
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
            assert.equal(result.scale, floor || low ? 0.8 : 1);
            const base = join(
              folder,
              id + '-' + backend.toLowerCase() + (floor || low ? '-80' : ''),
            );
            await page.waitForTimeout(180);
            await page.screenshot({ path: base + '.png' });
            if (process.argv.includes('--hold')) {
              const { first, ...stats } = await hold(page, 120, process.argv.includes('--rgba'));
              if (first) writeFileSync(base + '.canvas.png', Buffer.from(first, 'base64'));
              writeFileSync(base + '.hold.json', JSON.stringify(stats));
              assert(
                stats.rows.every((r) => r.changed === 0),
                'Unstable fixed camera ' + base,
              );
            }
            if (process.argv.includes('--lights')) {
              const report = await page.evaluate(() => window.artLights());
              assert(report.backend.includes(backend));
              assert(
                report.baseline.calls > 0 && report.baseline.calls <= 100,
                JSON.stringify(report),
              );
              writeFileSync(base + '.lights.json', JSON.stringify(report));
            }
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
              ...(hood && { viewMode: 'hood' }),
            });
            writeFileSync(base + '.json', JSON.stringify({ start, result }));
            if (id === 'S4' && process.argv.includes('--receiver')) {
              const pixel = await page.evaluate(sampleKarussell);
              writeFileSync(base + '.receiver.json', JSON.stringify(pixel));
            }
            if (checkDrs) await inspectDrs(page, base, result.scale, true);
            console.log(id, backend, result.tick, result.s, result.calls);
            assert.deepEqual(errors, []);
          } finally {
            await page.close();
          }
        }
      }
    }
  } finally {
    await browser.close();
  }
}, true);
