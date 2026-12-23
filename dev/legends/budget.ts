import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Browser } from 'playwright';
import { SETTINGS_KEY } from '../../src/settings-store';
import { legends, type Legend } from '../../src/shared/circuit/legends';
import type { TimeOfDay } from '../../src/shared/phase2-types';
import { installDrawCounter } from '../browser/draw-calls';
import { useLicense } from '../browser/licensed';
import { startShift } from '../browser/start-shift';
import { auditPage, withRelease, type Release } from './release-site';
import { cityTape, trackTape, type BudgetTape } from './budget-tape';
import { installMeter, attachNative } from './native-observer';

type Case = { stage: TimeOfDay; car: Legend | 'city'; height: number; fallback: boolean };
const args = process.argv.slice(2);
const quick = args.includes('--quick');
const include = (key: string, value: string) => {
  const v = args.find((s) => s.startsWith('--' + key + '='))?.split('=')[1];
  return !v || v.split(',').includes(value);
};
const log = (label: string, ...values: unknown[]) =>
  console.log(new Date().toISOString(), label, ...values);

function summary(columns: string[], data: number[], duration: number) {
  const n = columns.length;
  assert(data.length % n === 0);
  const column = (key: string) => {
    const k = columns.indexOf(key);
    assert(k >= 0);
    return data.filter((_, i) => i % n === k);
  };
  const intervals = column('ms');
  let ms = 0,
    count = 0;
  while (ms < duration * 1000 && count < intervals.length) ms += intervals[count++]!;
  assert(ms >= duration * 1000 && count > 0);
  const samples = (k: string) => column(k).slice(0, count);
  const top = (k: string) => Math.max(...samples(k));
  const times = intervals.slice(0, count).sort((a, b) => a - b);
  const percentile = (p: number) => +times[Math.ceil(count * p) - 1]!.toFixed(4);
  const native = samples('native'),
    calls = samples('calls');
  assert(times.every((t) => Number.isFinite(t) && t > 0));
  assert(calls.every((v, i) => v > 0 && native[i]! > 0));
  return {
    frames: count,
    seconds: ms / 1000,
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
    worst: percentile(1),
    slow: times.filter((t) => t > 33.4).length,
    calls: Math.max(top('calls'), top('native')),
    statsPeak: top('calls'),
    nativePeak: top('native'),
    triangles: top('triangles'),
    heapMiB: top('heapMiB'),
    maxSpeed: top('speed'),
    minScale: Math.min(...samples('scale')),
    maxScale: top('scale'),
    soundPeak: top('level'),
    audible: samples('level').filter((v) => v > 1e-5).length,
    ghostFrames: samples('ghost').filter(Boolean).length,
  };
}

async function measure(
  release: Release,
  browser: Browser,
  url: string,
  row: Case,
  tape: BudgetTape,
) {
  const { stage, car, height, fallback } = row;
  const backend = fallback ? 'webgl2' : 'webgpu',
    city = car === 'city';
  const width = height === 1080 ? 1920 : 1440;
  const dir = join(release.root, quick ? 'quick-budget' : 'budget');
  mkdirSync(dir, { recursive: true });
  const name = [car, stage, height, backend].join('-');
  const path = join(dir, name);
  if (args.includes('--resume') && existsSync(path + '.json')) {
    const old = JSON.parse(readFileSync(path + '.json', 'utf8'));
    assert.equal(old.candidate.zip, release.manifest.zip);
    assert(old.pass && old.digest === tape.digest && old.chrome === browser.version());
    return;
  }
  log('Measuring', name);
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const proof = auditPage(page, url);
  const cdp = await page.context().newCDPSession(page);
  const heap = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    return (await cdp.send('Runtime.getHeapUsage')).usedSize;
  };
  try {
    await page.addInitScript(installDrawCounter, fallback);
    await page.addInitScript(installMeter);
    await page.addInitScript(
      (key) =>
        localStorage.setItem(
          key,
          JSON.stringify({ language: 'en', muted: false, graphics: 'adaptive' }),
        ),
      SETTINGS_KEY,
    );
    if (city) await useLicense(page);
    const stop = await release.observe(page, url, city);
    await page.goto(url + '?seed=20261219');
    await page.waitForSelector('.title-track');
    if (city) await page.waitForFunction(() => !!window.releaseCity && !!window.zipRenderer);
    else {
      await page.click('.title-track');
      await page.click('.ct-roster button:last-child');
      await page.locator('.ct-routes button').nth(1).click();
      const selects = page.locator('.ct-selects select');
      await selects.first().selectOption(car);
      await selects.last().selectOption(stage);
      await page.click('.ct-go');
      await page.waitForSelector('.ct-sectors');
      await page.waitForFunction(
        () =>
          window.zipSession?.renderer['playback'] &&
          /Game AI ·/.test(document.querySelector('.ct-ghost-source')!.textContent!),
      );
    }
    await stop();
    const control = await page.evaluateHandle(attachNative, { stage, city, quick, tape });
    const before = await heap();
    if (city) await startShift(page);
    else {
      await page.keyboard.press('Shift');
      await page.waitForFunction(() => window.releaseMeter?.context.state === 'running');
      await control.evaluate((c) => c.go());
    }
    await page.waitForFunction((c) => c.finished(), control, {
      polling: 500,
      timeout: (tape.seconds + 70) * 1000,
    });
    const { values, columns, ...result } = await control.evaluate((c) => c.read());
    await page.screenshot({ path: path + '.png' });
    const first = summary(columns, values, quick ? 10 : 180);
    const all = quick || tape.seconds === 180 ? first : summary(columns, values, tape.seconds);
    const after = await heap();
    const actual = await page.evaluate(() => (window.drawCount.webgpu ? 'webgpu' : 'webgl2'));
    assert.equal(actual, backend);
    assert.equal(result.stage, stage);
    assert.equal(result.revisions, 0);
    if (!city) assert(result.ghostTime && result.ghostTime > 0);
    if (!quick && city) {
      assert.equal(result.settlement, tape.settlement);
      assert(result.trips && result.crossings > 0);
    }
    const valid = (r: typeof all) =>
      r.p95 <= 17 &&
      r.p99 <= 33.4 &&
      r.calls <= 100 &&
      r.soundPeak > 0 &&
      r.audible >= r.frames * 0.95;
    const pass = valid(first) && valid(all) && (city || quick || all.ghostFrames > 0);
    const report = {
      ...(await proof()),
      tools: release.tools,
      chrome: browser.version(),
      car,
      stage,
      width,
      height,
      backend,
      seed: tape.seed,
      digest: tape.digest,
      warmup: tape.warmup,
      quick,
      first,
      all,
      pass,
      before,
      after,
      result,
      columns,
    };
    writeFileSync(path + '.f64.gz', gzipSync(Float64Array.from(values)));
    writeFileSync(path + '.json', JSON.stringify(report, null, 2) + '\n');
    log(
      'Result',
      name,
      pass,
      first.p95,
      first.p99,
      all.calls,
      all.ghostFrames,
      all.audible,
      result.settlement,
    );
    if (!quick) assert(pass, JSON.stringify(all));
  } catch (e) {
    await page.screenshot({ path: path + '-interrupted.png' }).catch(() => {});
    throw e;
  } finally {
    await page.close();
  }
}

await withRelease(async (release, browser, url) => {
  let count = 0;
  for (const car of ['city', ...legends] as const) {
    if (!include('car', car)) continue;
    let cached: BudgetTape | undefined;
    for (const stage of ['evening_rush', 'midday', 'late_night'] as const) {
      if (!include('stage', stage) || (car !== 'city' && stage === 'evening_rush')) continue;
      const tape =
        car === 'city' ? await cityTape(stage) : (cached ??= await trackTape(release.root, car));
      for (const height of [900, 1080])
        for (const fallback of [false, true]) {
          if (
            !include('height', String(height)) ||
            !include('backend', fallback ? 'webgl2' : 'webgpu')
          )
            continue;
          await measure(release, browser, url, { stage, car, height, fallback }, tape);
          count++;
        }
    }
  }
  assert(count);
});
