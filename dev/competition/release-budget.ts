import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import type { Browser, Page } from 'playwright';
import { SETTINGS_KEY } from '../../src/settings-store';
import { courses } from '../../src/shared/circuit/setup';
import { installDrawCounter } from '../browser/draw-calls';
import { installClock } from '../browser/keyboard';
import { installMeter } from '../legends/native-observer';
import { auditPage, withRelease, type Release } from '../legends/release-site';
import { competitionTape, type CompetitionTape, type EventKind } from './release-tape';
import { observeContest } from './release-observer';
import { contestStats } from './release-stats';

const args = process.argv.slice(2);
const quick = args.includes('--quick'),
  sweep = args.includes('--sweep');
const long = args.includes('--long'),
  sizes = args.includes('--sizes');
assert(!(quick && sweep) && !(long && sizes));
const include = (key: string, value: string | number) => {
  const choice = args.find((s) => s.startsWith('--' + key + '='))?.split('=')[1];
  return !choice || choice.split(',').includes(String(value));
};
const log = (...values: unknown[]) => console.log(new Date().toISOString(), ...values);
const stages = ['midday', 'late_night'] as const;
type Row = { stage: (typeof stages)[number]; height: number; backend: 'webgpu' | 'webgl2' };

async function enter(page: Page, tape: CompetitionTape, stage: Row['stage']) {
  await page
    .locator('.ct-routes button')
    .nth(courses.findIndex((c) => c.id === tape.id))
    .click();
  if (tape.kind === 'race') {
    await page.click('.ct-race');
    await page.selectOption('.ct-count', String(tape.initial.length));
    await page
      .locator('.ct-grid-laps button')
      .nth(tape.laps - 1)
      .click();
  } else if (tape.kind === 'battle') {
    await page.click('.ct-battle');
    await page.locator('.ct-battle-route select').first().selectOption('3');
  } else {
    await page.locator('.ct-setup>.ct-choice:first-child button').nth(1).click();
    await page.check('.ct-live-option');
  }
  const selectors = page.locator('.ct-selects select');
  await selectors.first().selectOption(tape.model);
  await selectors.nth(1).selectOption(stage);
  await page.click('.ct-go');
  await page.waitForFunction(
    () => !!window.zipSession && !!document.querySelector('.ct-live'),
    undefined,
    { polling: 50 },
  );
  if (sweep) await page.evaluate(() => window.replayKeys(['', '', '']));
  await page.keyboard.press('Shift');
  await page.waitForFunction(() => window.releaseMeter?.context.state === 'running', undefined, {
    polling: 50,
  });
}

async function leaveRace(page: Page) {
  await page.keyboard.press('Escape');
  await page.click('.ct-retire');
  await page.click('.ct-result .ct-leave');
  await page.waitForFunction(() => !!document.querySelector('.ct-menu'), undefined, {
    polling: 50,
  });
  await page.evaluate(() => {
    delete window.zipSession;
    delete window.releaseMeter;
  });
}
async function run(page: Page, tape: CompetitionTape) {
  const test = await page.evaluateHandle(observeContest, tape);
  try {
    await test.evaluate((t) => t.start());
    if (sweep) {
      let finished = false;
      for (let j = 0; !finished && j < 2 * tape.seconds; j++)
        finished = await test.evaluate((t) => t.advance());
      assert(finished, 'Incomplete preview');
    } else {
      await page.waitForFunction((t) => t.finished(), test, {
        polling: 500,
        timeout: (tape.seconds * 1.4 + 55) * 1000,
      });
    }
    const { data, ...result } = await test.evaluate((t) => t.read());
    const raw = Buffer.from(data, 'base64');
    const frames = new Float64Array(raw.buffer, raw.byteOffset, raw.byteLength / 8);
    return { result, raw, summary: contestStats(tape, result, frames) };
  } finally {
    await test.dispose();
  }
}

async function measure(
  release: Release,
  browser: Browser,
  url: string,
  row: Row,
  tape: CompetitionTape,
  reentry?: CompetitionTape,
) {
  const { height, backend, stage } = row,
    width = height === 1080 ? 1920 : 1440;
  const dir = join(
    release.root,
    sweep ? 'sweep' : quick ? 'quick' : long ? 'endurance' : sizes ? 'sizes' : 'timing',
  );
  mkdirSync(dir, { recursive: true });
  const name = [tape.id, tape.kind, tape.initial.length, stage, height, backend].join('-');
  const path = join(dir, name);
  if (args.includes('--resume') && existsSync(path + '.json')) {
    const previous = JSON.parse(readFileSync(path + '.json', 'utf8'));
    assert.equal(previous.candidate.zip, release.manifest.zip);
    assert.equal(previous.tape.digest, tape.digest);
    assert.equal(previous.chrome, browser.version());
    const raw = gunzipSync(readFileSync(path + '.f64.gz'));
    const data = new Float64Array(raw.buffer, raw.byteOffset, raw.byteLength / 8);
    assert.deepEqual(previous.summary, contestStats(tape, previous.result, data));
    assert(previous.summary.pass && (!long || previous.reentry?.summary.pass));
    return;
  }
  log('Start', name, tape.seconds);
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const proof = auditPage(page, url);
  const cdp = await page.context().newCDPSession(page);
  const heap = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    return (await cdp.send('Runtime.getHeapUsage')).usedSize;
  };
  try {
    if (sweep) await page.addInitScript(installClock, 50);
    await page.addInitScript(installDrawCounter, backend === 'webgl2');
    await page.addInitScript(installMeter);
    await page.addInitScript(
      (key) =>
        localStorage.setItem(
          key,
          JSON.stringify({ language: 'en', muted: false, graphics: 'adaptive' }),
        ),
      SETTINGS_KEY,
    );
    const stop = await release.observe(page, url, false);
    await page.goto(url);
    await page.click('.title-track');
    await enter(page, tape, stage);
    await stop();
    const before = await heap();
    const { result, summary, raw } = await run(page, tape);
    await page.screenshot({ path: path + '.png' });
    writeFileSync(path + '.f64.gz', gzipSync(raw));
    assert.deepEqual(
      [
        result.backend.toLowerCase(),
        result.api,
        result.stage,
        result.width,
        result.height,
        result.ratio,
      ],
      [backend, backend, stage, width, height, 1],
    );
    const after = await heap();
    let again;
    if (reentry) {
      await leaveRace(page);
      const menu = await heap();
      const detach = await release.observe(page, url, false);
      await enter(page, reentry, stage);
      await detach();
      const second = await run(page, reentry);
      await page.screenshot({ path: path + '-again.png' });
      assert.deepEqual(
        [second.result.api, second.result.backend.toLowerCase(), second.result.stage],
        [backend, backend, stage],
      );
      writeFileSync(path + '-again.f64.gz', gzipSync(second.raw));
      const { data: _, ...info } = reentry;
      again = {
        tape: info,
        summary: second.summary,
        result: second.result,
        menu,
        after: await heap(),
      };
    }
    const { data: _, ...settings } = tape;
    const report = {
      ...(await proof()),
      tools: release.tools,
      chrome: browser.version(),
      backend,
      stage,
      width,
      height,
      quick,
      sweep,
      tape: settings,
      summary,
      result,
      before,
      after,
      reentry: again,
    };
    writeFileSync(path + '.json', JSON.stringify(report, null, 2) + '\n');
    log(
      'Result',
      name,
      summary.pass,
      summary.frames,
      summary.p95,
      summary.p99,
      summary.calls,
      summary.audible,
      result.round,
    );
    if (!sweep) assert(summary.pass && (!again || again.summary.pass), JSON.stringify(summary));
  } catch (e) {
    await page.screenshot({ path: path + '-error.png' }).catch(() => {});
    console.error((await page.innerText('body').catch(() => '')).slice(0, 300));
    throw e;
  } finally {
    await page.close();
  }
}

await withRelease(async (release, browser, url) => {
  let cases = 0;
  const seconds = quick ? 32 : long ? 1800 : 180;
  const kinds: EventKind[] = sizes ? ['live', 'race'] : long ? ['race'] : ['race', 'battle'];
  const reentry = long ? await competitionTape(release.site, 'gp', 'battle', 32) : undefined;
  for (const { id } of courses) {
    if (!include('track', id) || ((long || sizes) && id !== 'north')) continue;
    for (const kind of kinds) {
      if (!include('kind', kind)) continue;
      for (const size of kind !== 'race'
        ? ([2] as const)
        : sizes
          ? ([2, 4, 6] as const)
          : ([8] as const)) {
        if (!include('size', size)) continue;
        let tape: CompetitionTape | undefined;
        for (const stage of stages)
          for (const height of [900, 1080]) {
            if (!include('stage', stage) || !include('height', height)) continue;
            if (long && (height !== 1080 || stage !== 'late_night')) continue;
            if (sizes && (height !== 900 || (kind === 'live' && stage !== 'midday'))) continue;
            for (const backend of ['webgpu', 'webgl2'] as const) {
              if (!include('backend', backend)) continue;
              tape ??= await competitionTape(release.site, id, kind, seconds, size);
              await measure(release, browser, url, { stage, height, backend }, tape, reentry);
              cases++;
            }
          }
      }
    }
  }
  assert(cases > 0);
  log('Conditions', cases);
});
