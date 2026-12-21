import { chromium, type Browser, type Page } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { courses, type CourseId } from '../../src/shared/circuit/setup';
import { withPreview } from '../circuit/preview';
import { sourceRevision } from '../headless/revision';
import type {} from './cell-probe';
import type {} from '../circuit/film-probe';

const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/transitions';
const base = process.env.REDLINE_COMPARE_DIR;
const revision = sourceRevision();
const sample = process.argv.includes('--one');
const peaks = process.argv.includes('--switches');
const study = process.argv.includes('--baseline');
mkdirSync(dir, { recursive: true });
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

async function inspect(
  browser: Browser,
  url: string,
  backend: string,
  track: CourseId,
  night: boolean,
  run: (page: Page) => Promise<void>,
) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || /shader error|validation error/i.test(m.text()))
      errors.push(m.text());
  });
  try {
    if (backend === 'webgl2')
      await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
    await page.goto(url + '?canopy');
    await page.click('.title-track');
    await page
      .locator('.ct-routes button')
      .nth(courses.findIndex((c) => c.id === track))
      .click();
    await page.locator('.ct-selects select').first().selectOption('ff_compact');
    await page
      .locator('.ct-selects select')
      .last()
      .selectOption(night ? 'late_night' : 'midday');
    await page.click('.ct-go');
    await page.waitForSelector('.ct-live');
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.fonts.ready);
    await run(page);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
async function frame(page: Page, path: string) {
  await page.evaluate(async () => {
    await window.circuitHooks.renderer.afterSubmission();
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
  return page.screenshot({ path: join(dir, path + '.png') });
}
function pixels(png: Buffer) {
  const rgb = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', 'pipe:0', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'],
    { input: png, maxBuffer: 4_000_000 },
  );
  assert.equal(rgb.length, 1280 * 720 * 3);
  return rgb;
}
function difference(a: Buffer, b: Buffer) {
  let changed = 0,
    delta = 0;
  if (!a.equals(b)) {
    const x = pixels(a),
      y = pixels(b);
    for (let i = 0; i < x.length; i += 3) {
      const d = Math.max(
        Math.abs(x[i]! - y[i]!),
        Math.abs(x[i + 1]! - y[i + 1]!),
        Math.abs(x[i + 2]! - y[i + 2]!),
      );
      if (d) changed++;
      delta = Math.max(delta, d);
    }
  }
  return { changed, delta };
}

async function passage(
  page: Page,
  backend: string,
  id: string,
  target: number,
  speed: number,
  forest: boolean,
  direction: number,
) {
  const key = [id, forest ? 'tree' : 'ground', direction === 1 ? 'in' : 'out', backend].join('-');
  const start = await page.evaluate((v) => window.cellAudit.line(...v), [
    target,
    forest,
    direction,
    speed,
  ] as const);
  const rows = [];
  let switched = 0;
  for (let i = 0; i < 7; i++) {
    const r = await page.evaluate(() => window.cellAudit.next());
    assert(r.backend.toLowerCase().endsWith(backend) && r.calls > 0 && r.calls <= 100);
    const { state: s } = r;
    assert.equal(s.tick, i + 1);
    assert(s.speed > speed * 3.6 * 0.95 && !s.collisions);
    const live = await frame(page, key + '-' + i);
    let control = null;
    if (s.from !== s.to) {
      switched++;
      const switchedGroups = await page.evaluate(() => window.cellAudit.alternate(true));
      const before = await frame(page, key + '-previous');
      const restored = await page.evaluate(() => window.cellAudit.alternate(false));
      assert.deepEqual(restored, switchedGroups);
      if (!study && id.endsWith('-peak')) assert(switchedGroups.instances > 0, key);
      const replay = await frame(page, key + '-repeat');
      control = {
        switchedGroups,
        before: sha(before),
        repeat: sha(replay),
        seam: difference(live, before),
        same: difference(live, replay),
      };
      assert(
        control.same.delta <= 1 && control.same.changed <= 128,
        'Fixed camera not repeatable ' + key + JSON.stringify(control),
      );
      if (!study)
        assert(
          control.seam.delta <= 1 && control.seam.changed <= 128,
          'Streaming seam ' + key + JSON.stringify(control.seam),
        );
    }
    rows.push({ ...r, image: sha(live), control });
  }
  assert.equal(switched, 1);
  writeFileSync(join(dir, key + '.json'), JSON.stringify({ revision, start, rows }));
  if (base) {
    const a = JSON.parse(readFileSync(join(base, key + '.json'), 'utf8'));
    assert.deepEqual(start, a.start);
    rows.forEach((r, i) => assert.deepEqual(r.state, a.rows[i].state, key + '-' + i));
  }
  console.log(key, start.marker.s.toFixed(2), rows.find((x) => x.control)?.control?.seam);
}

function mask(image: Buffer, sign: boolean) {
  // The solid diagnostic swatch reads 250,46,230 after the renderer output transform.
  const rgb = pixels(image),
    points = [];
  for (let y = 0; y < 720; y++)
    for (let x = 0; x < 1280; x++) {
      if (sign && (x > 340 || x < 70 || y > 431 || y < 210)) continue;
      const i = (y * 1280 + x) * 3;
      if (rgb[i]! > 239 && rgb[i + 1]! < 54 && rgb[i + 2]! > 220) points.push(y * 1280 + x);
    }
  assert(points.length > 10, 'Missing protected pixels');
  return points;
}
async function sight(
  page: Page,
  backend: string,
  kind: 'sign' | 'exit' | 'ghost',
  station: number,
) {
  const key = kind + '-' + backend;
  const start = await page.evaluate(({ lap, s }) => window.circuitFootage.prepare(lap, s, 60), {
    lap: kind === 'ghost' ? 2 : 1,
    s: station,
  });
  const rows = [];
  for (let i = 0; i < 7; i++) {
    const r = await page.evaluate(() => window.circuitFootage.still());
    assert(r.backend.toLowerCase().endsWith(backend) && r.tick === start.tick + i + 1);
    const live = await frame(page, key + '-' + i);
    const count = await page.evaluate((k) => window.cellAudit.mask(k, false), kind);
    assert(count > 0);
    const shown = mask(await frame(page, key + '-' + i + '-mask'), kind === 'sign');
    await page.evaluate((k) => window.cellAudit.mask(k, true), kind);
    const potential = mask(await frame(page, key + '-' + i + '-clear'), kind === 'sign');
    const points = new Set(shown);
    const lost = potential.filter((i) => !points.has(i));
    rows.push({
      state: r,
      count,
      image: sha(live),
      shown: shown.length,
      total: potential.length,
      lost,
    });
  }
  writeFileSync(join(dir, key + '.json'), JSON.stringify({ revision, start, rows }));
  if (base) {
    const prev = JSON.parse(readFileSync(join(base, key + '.json'), 'utf8'));
    assert.deepEqual(start, prev.start);
    rows.forEach((r, i) => {
      assert.deepEqual(r.state, prev.rows[i].state);
      assert(r.shown >= prev.rows[i].shown, key + ' lost marker area');
      assert(
        r.lost.every((j) => prev.rows[i].lost.includes(j)),
        key + ' ' + i,
      );
    });
  }
  console.log(
    key,
    rows.map((r) => [r.shown, r.lost.length]),
  );
}

await withPreview(async (url) => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const backend of sample ? ['webgpu'] : ['webgpu', 'webgl2']) {
      for (const track of ['gp', 'north', 'south'] as const) {
        if (sample && track === 'south') continue;
        await inspect(browser, url, backend, track, false, async (page) => {
          for (const [course, id, s, speed] of [
            ['gp', 'arena', 600, 17],
            ['gp', 'hairpin', 2270, 24],
            ['north', 'fast', 19000, 43],
            ['north', 'bank', 12012, 14],
            ['south', 'crest', 5365, 23],
            // Largest change of resident trees per course among eligible
            // transverse crossings, including those outside the five views.
            ['gp', 'gp-peak', 1538.87, 23],
            ['north', 'north-peak', 16995.69, 43],
            ['south', 'south-peak', 5326.84, 24],
          ] as const) {
            if (course !== track || (sample && !['hairpin', 'fast'].includes(id))) continue;
            const peak = id.endsWith('-peak');
            if (peaks && !peak) continue;
            for (const forest of peak ? [true] : [true, false])
              for (const direction of [1, -1])
                await passage(page, backend, id, s, speed, forest, direction);
          }
        });
      }
      if (peaks) continue;
      for (const [track, kind, s] of [
        ['gp', 'sign', 2270],
        ['north', 'exit', 19000],
        ['north', 'ghost', 11000],
      ] as const)
        await inspect(browser, url, backend, track, kind === 'ghost', (page) =>
          sight(page, backend, kind, s),
        );
      console.log(backend, browser.version());
    }
  } finally {
    await browser.close();
  }
}, true);
