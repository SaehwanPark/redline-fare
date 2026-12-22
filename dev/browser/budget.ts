import { graphicsError } from './graphics-errors';
import { sourceRevision } from '../headless/revision';
import { useLicense } from './licensed';
import { startShift } from './start-shift';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { build, preview } from 'vite';

const outDir = mkdtempSync(join(tmpdir(), 'redline-local-budget-'));
const exercise = process.argv.includes('--drs');
const dir =
  process.env.REDLINE_VIEWS_DIR ??
  (exercise ? 'artifacts/browser/budget/drs' : 'artifacts/browser/budget');
mkdirSync(dir, { recursive: true });

async function measure(url: string, fallback: boolean) {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader', '--enable-precise-memory-info'],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' || graphicsError.test(msg.text())) errors.push(msg.text());
    });
    if (fallback)
      await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
    await useLicense(page);
    await page.goto(url + '?seed=20261219' + (exercise ? '#drs' : ''));
    // The trusted Enter gesture starts the simulation and unlocks audio.
    await startShift(page);
    const handle = await page.waitForFunction(() => window.readDriveBudget(), null, {
      timeout: 600000,
      polling: 1000,
    });
    const result = await handle.jsonValue();
    assert(result);
    const { fields, data, ...meta } = result;
    const rows: number[][] = [];
    for (let i = 0; i < data.length; i += fields.length)
      rows.push(data.slice(i, i + fields.length));
    const column = (field: string) => rows.map((row) => row[fields.indexOf(field)]!);
    const times = column('frameMs');
    const ordered = [...times].sort((a, b) => a - b);
    const scale = column('drs');
    const floor = times.filter((_, i) => Math.round(scale[i]! * 100) === 80).sort((a, b) => a - b);
    const percentile = (fraction: number) => ordered[Math.ceil(fraction * ordered.length) - 1]!;
    const peak = (field: string) => column(field).reduce((a, b) => Math.max(a, b));
    const elapsedSec = times.reduce((s, n) => s + n, 0) / 1000;
    const threeMinutes = rows.findIndex((r) => r[fields.indexOf('tick')]! >= (8 + 180) * 120) + 1;
    assert(threeMinutes > 0);
    const initial = times.slice(0, threeMinutes).sort((a, b) => a - b);
    const report = {
      ...meta,
      browser: browser.version(),
      revision: sourceRevision(),
      frames: rows.length,
      initial: {
        frames: threeMinutes,
        p95: initial[Math.ceil(threeMinutes * 0.95) - 1]!,
        p99: initial[Math.ceil(threeMinutes * 0.99) - 1]!,
      },
      elapsedSec,
      meanFps: rows.length / elapsedSec,
      floorFrames: floor.length,
      floorP95Ms: floor[Math.ceil(floor.length * 0.95) - 1] ?? null,
      floorP99Ms: floor[Math.ceil(floor.length * 0.99) - 1] ?? null,
      over17Ms: times.filter((t) => t > 17).length,
      over33Ms: times.filter((t) => t > 33.4).length,
      p50Ms: percentile(0.5),
      p95Ms: percentile(0.95),
      p99Ms: percentile(0.99),
      over500Ms: times.filter((t) => t > 500).length,
      worstFrame: rows[times.indexOf(percentile(1))],
      peakHeapMiB: peak('heapMiB'),
      peakCalls: peak('drawCalls'),
      peakTriangles: peak('triangles'),
      scales: [...new Set(column('drs').map((s) => Math.round(100 * s)))],
      fields,
      errors,
    };
    console.log({ ...report, sizes: report.sizes.map((r) => r.scale) });
    const file = dir + (fallback ? '/webgl2' : '/default');
    writeFileSync(file + '.json', JSON.stringify(report, null, 2));
    writeFileSync(
      file + '.csv',
      [fields.join(','), ...rows.map((r) => r.join(','))].join('\n') + '\n',
    );
    assert.deepEqual(errors, []);
    assert.equal(report.exercise, exercise);
    if (exercise) {
      assert(report.floorFrames >= 7000);
      assert(
        report.floorP95Ms !== null &&
          report.floorP99Ms !== null &&
          report.floorP95Ms <= 17 &&
          report.floorP99Ms <= 33.4,
      );
      const initial = report.sizes[0]!;
      assert.equal(initial.scale, 100);
      assert.equal(report.sizes.at(-1)?.scale, 100);
      assert(report.sizes.some((r) => r.scale === 80));
      for (const r of report.sizes) {
        assert(
          r.width === (1280 * r.dpr * r.scale) / 100 && r.height === (720 * r.dpr * r.scale) / 100,
        );
        assert(
          r.cssWidth === 1280 && r.cssHeight === 720 && r.hudWidth === 1280 && r.hudHeight === 720,
        );
        assert(r.speedFont === initial.speedFont && parseFloat(r.speedFont) > 10);
        assert(r.mapBox > 0 && r.mapWidth === r.mapHeight && r.mapWidth === r.mapBox * r.dpr);
      }
    }
    assert.equal(report.stage, 'evening_rush');
    assert.equal(report.poseChanges, 0);
    assert(fallback ? report.backend.includes('WebGL2') : report.backend === 'WebGPU');
    assert(report.elapsedSec >= 209.9, 'Missing end of first fare measurement');
    assert.equal(report.firstSettlementTick, 24638);
    assert(report.initial.p95 <= 17 && report.initial.p99 <= 33.4);
    assert(report.trips > 0 && report.chunks > 0);
    assert(report.peakCalls > 0 && report.peakCalls <= 100);
    assert(
      report.p95Ms <= 17 && report.p99Ms <= 33.4,
      report.backend +
        ' missed the 60 Hz frame-time budget (' +
        report.p95Ms +
        ' ms / ' +
        report.p99Ms +
        ' ms)',
    );
  } finally {
    await browser.close();
  }
}

try {
  await build({
    build: { outDir },
    plugins: [
      {
        name: 'redline-local-budget',
        transformIndexHtml: {
          order: 'pre',
          handler: () => [
            {
              tag: 'script',
              attrs: { type: 'module', src: '/dev/browser/budget-observer.ts' },
              injectTo: 'head',
            },
          ],
        },
      },
    ],
  });
  const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 4197 } });
  try {
    const url = server.resolvedUrls?.local[0];
    assert(url);
    const failures: unknown[] = [];
    for (const fallback of [false, true]) {
      try {
        await measure(url, fallback);
      } catch (e) {
        failures.push(e);
      }
    }
    if (failures.length) throw new AggregateError(failures, 'Check both frame reports');
  } finally {
    await server.close();
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
