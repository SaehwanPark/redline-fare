import { referenceFor } from '../../src/data/circuit-references';
import { parseSetup } from '../../src/shared/circuit/setup';
import index from '../../src/data/generated/circuit-index.json';
import { sourceRevision } from '../headless/revision';
import { chromium } from 'playwright';
import type {} from './probe';
import { withPreview } from './preview';
import { SETTINGS_KEY } from '../../src/settings-store';
import { writeFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const ai = process.argv.includes('--ai');
const fullHD = process.argv.includes('--1080p');
const viewport = fullHD ? { width: 1920, height: 1080 } : { width: 1440, height: 900 };
const dir =
  process.env.REDLINE_VIEWS_DIR ?? 'artifacts/browser/circuit-budget' + (fullHD ? '-1080p' : '');
mkdirSync(dir, { recursive: true });
const revision = sourceRevision();
const quick = process.argv.includes('--quick');
const seconds = quick ? 10 : 180;
const stamp = ['midday', 'late_night'] as const;
async function sample(url: string, fallback: boolean, time: (typeof stamp)[number]) {
  const name = (fallback ? 'gl' : 'gpu') + '-' + time;
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-precise-memory-info'],
  });
  try {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(
      ({ key, fallback }) => {
        if (fallback) Object.defineProperty(navigator, 'gpu', { value: undefined });
        localStorage.setItem(
          key,
          JSON.stringify({ muted: false, language: 'ko', graphics: 'adaptive' }),
        );
      },
      { key: SETTINGS_KEY, fallback },
    );
    const cdp = await page.context().newCDPSession(page);
    const heap = async () => {
      await cdp.send('HeapProfiler.collectGarbage');
      return (await cdp.send('Runtime.getHeapUsage')).usedSize;
    };
    const start = performance.now();
    await page.goto(url);
    await page.click('.title-track');
    await page.locator('.ct-routes button').nth(1).click();
    await page.locator('.ct-selects select').first().selectOption('rr_classic');
    await page.locator('.ct-selects select').last().selectOption(time);
    if (ai) {
      await page.click('.ct-mode button:first-child');
      await page.click('.ct-road-ghost');
    }
    const menu = performance.now();
    await page.click('.ct-go');
    await page.waitForFunction(() => window.circuitProbe?.stats().drawCalls > 0);
    if (ai) await page.locator('.ct-ghost-source').filter({ hasText: 'Comfort' }).waitFor();
    const first = performance.now();
    // Deliver a trusted gesture after the input adapter exists to unlock Web Audio.
    await page.keyboard.press('w');
    const cold = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .reduce((s, r) => s + (r as PerformanceResourceTiming).transferSize, 0),
    );
    const heapStart = await heap();
    const drive = (d: number) => page.evaluate((d) => window.circuitProbe.drive(2, d), d);
    await drive(quick ? 11610 : 11000);
    await page.evaluate(() => window.circuitProbe.coast(115));
    async function shot(key: string) {
      await page.waitForTimeout(280);
      await page.screenshot({ path: dir + '/' + name + '-' + key + '.png' });
    }
    const ghost = await page.evaluate(() => window.circuitProbe.ghost());
    const backend = await page.evaluate(() => window.circuitProbe.stats().backendName);
    assert(fallback ? backend.includes('WebGL2') : backend === 'WebGPU');
    assert(ghost.bytes > 0);
    if (ai)
      assert.equal(
        ghost.time,
        referenceFor(parseSetup({ id: 'north', car: 'rr_classic' }), index.north.version)!.time,
      );
    const before = await heap();
    await shot('approach');
    const run = (n: number) => page.evaluate((n) => window.circuitProbe.measure(n), n);
    await run(3 * 120);
    const { frames, end } = await run(seconds * 120);
    await shot('finish');
    const after = await heap();
    const values = (k: number) => frames.filter((_, i) => i % 6 === k);
    const intervals = values(0);
    const worst = intervals.indexOf(Math.max(...intervals));
    const sorted = [...intervals].sort((a, b) => a - b);
    const percentile = (p: number) => +sorted[Math.ceil(sorted.length * p) - 1]!.toFixed(3);
    const summary = {
      name,
      revision,
      backend,
      viewport,
      seconds,
      frames: intervals.length,
      p50: percentile(0.5),
      p95: percentile(0.95),
      p99: percentile(0.99),
      max: percentile(1),
      over34: intervals.filter((t) => t > 33.4).length,
      worstM: Math.round(values(4)[worst]!),
      calls: Math.max(...values(1)),
      triangles: Math.max(...values(2)),
      scale: [Math.min(...values(3)), Math.max(...values(3))],
      heap: [heapStart, before, after],
      peakMiB: Math.max(...values(5)),
      cold,
      titleMs: Math.round(menu - start),
      courseMs: Math.round(first - menu),
      ghostBytes: ghost.bytes,
      ghostTime: ghost.time,
      ai,
      chrome: browser.version(),
      end,
    };
    console.log(JSON.stringify(summary));
    writeFileSync(dir + '/' + name + '.json', JSON.stringify({ summary, frames }));
    assert.deepEqual(errors, []);
    assert(summary.calls <= 100 && cold <= 20 * 1024 ** 2);
    return summary;
  } finally {
    await browser.close();
  }
}
await withPreview(async (url) => {
  const results = [];
  let reference: number[] | undefined;
  for (const time of stamp) {
    for (const fallback of [false, true]) {
      const summary = await sample(url, fallback, time);
      results.push(summary);
      if (reference) assert.deepEqual(reference, summary.end);
      else reference = summary.end;
    }
  }
  writeFileSync(dir + '/summary.json', JSON.stringify(results, null, 2));
  for (const s of results) assert(s.p95 <= 17 && s.p99 <= 33.4, s.name + ' frame budget');
});
