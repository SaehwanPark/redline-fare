import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { SETTINGS_KEY } from '../../src/settings-store';
import { legends, type Legend } from '../../src/shared/circuit/legends';
import { holdCircuit } from '../art/zip-driver';
import { frameTape, markers } from './frame-tape';
import { frameObserver } from './frame-observer';
import { survey } from './frame-check';
import { hash } from './inputs';
import { withRelease, auditPage, type Release } from './release-site';

async function check(
  release: Release,
  browser: Browser,
  url: string,
  car: Legend,
  tape: Awaited<ReturnType<typeof frameTape>>,
  fallback: boolean,
  night: boolean,
) {
  const dir = join(release.root, 'views', car);
  mkdirSync(dir, { recursive: true });
  const backend = fallback ? 'webgl2' : 'webgpu',
    time = night ? 'late_night' : 'midday';
  const name = backend + '-' + (night ? 'night' : 'day');
  const prefix = join(dir, name);
  if (process.argv.includes('--resume') && existsSync(prefix + '.json')) {
    const r = JSON.parse(readFileSync(prefix + '.json', 'utf8'));
    assert.equal(r.poses, tape.poses);
    assert.equal(r.candidate.zip, release.manifest.zip);
    return;
  }
  const prior: ReturnType<ReturnType<typeof survey>>[] = JSON.parse(
    readFileSync(join('docs/data/legends', car, 'views.json'), 'utf8'),
  )[name];
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  });
  const proof = auditPage(page, url);
  try {
    if (fallback)
      await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
    await page.addInitScript(
      ({ key, car, time }) => {
        localStorage.setItem(key, JSON.stringify({ language: 'ko', muted: true }));
        localStorage.setItem(
          'drive-lets-drive:circuit:v1',
          JSON.stringify({
            id: 'north',
            group: 'legends',
            legend: car,
            legendGhost: 'personal',
            time,
          }),
        );
      },
      { key: SETTINGS_KEY, car, time },
    );
    const stop = await release.observe(page, url, false);
    await page.goto(url);
    await page.click('.title-track');
    const selects = page.locator('.ct-selects select');
    assert.equal(await selects.first().inputValue(), car);
    assert.equal(await selects.last().inputValue(), time);
    await page.evaluate(holdCircuit);
    await page.locator('.ct-go').evaluate((el: HTMLButtonElement) => el.click());
    await page.locator('.ct-sectors').waitFor({ state: 'attached' });
    await stop();
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.fonts.ready);
    const observer = await page.evaluateHandle(frameObserver, tape);
    const inspect = survey(),
      frames = [];
    for (const [i, marker] of markers.entries()) {
      await observer.evaluate((o, j) => o.advance(j), i);
      for (const hood of [false, true]) {
        if (frames.length) {
          await page.keyboard.press('v');
          if (!hood) await page.keyboard.press('v');
        }
        const f = await observer.evaluate((o, h) => o.capture(h), hood);
        assert(f.model === car && f.backendName.toLowerCase().endsWith(backend));
        const result = inspect(f);
        const before: ReturnType<typeof inspect> = prior[i * 2 + Number(hood)]!;
        assert.equal(before.hood, hood);
        const shift = {
          ticks: f.tick - before.tick,
          metres: f.s - before.s,
          speed: f.speed - before.speed,
          fov: f.fov - before.fov,
          calls: f.drawCalls - before.drawCalls,
          gap: result.maxGap - before.maxGap,
          clearance: result.minClearance - before.minClearance,
        };
        assert.deepEqual(
          result.inside.map((b) => b.name),
          before.inside.map((b: { name: string }) => b.name),
        );
        let png;
        if (marker === 4824 || marker === 19107) {
          await page.evaluate(() => window.zipSession!.renderer.afterSubmission());
          const path = prefix + '-' + marker + '-' + (hood ? 'hood' : 'chase') + '.png';
          png = hash(await page.screenshot({ path }));
        }
        frames.push({ ...result, marker, shift, png });
      }
    }
    const poses = Buffer.from(await observer.evaluate((o) => o.finish())).toString('hex');
    assert.equal(poses, tape.poses);
    const boards = frames.flatMap((r) => r.inside);
    assert.equal(frames.length, 12);
    assert(boards.length);
    const report = {
      ...(await proof()),
      tools: release.tools,
      chrome: browser.version(),
      backend,
      car,
      time,
      input: tape.input,
      poses,
      frames,
    };
    writeFileSync(prefix + '.json', JSON.stringify(report, null, 2) + '\n');
    console.log(
      car,
      name,
      poses.slice(0, 10),
      boards.length,
      Math.max(...frames.map((f) => f.drawCalls)),
    );
  } catch (e) {
    console.error(car, name, (await page.innerText('body')).slice(-300));
    await page.screenshot({ path: prefix + '-failure.png' });
    throw e;
  } finally {
    await page.close();
  }
}
await withRelease(async (release, browser, url) => {
  for (const car of legends) {
    const tape = await frameTape(car);
    for (const fallback of [false, true])
      for (const night of [false, true])
        await check(release, browser, url, car, tape, fallback, night);
  }
});
