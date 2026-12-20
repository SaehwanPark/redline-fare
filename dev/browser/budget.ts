import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { build, preview } from 'vite';

const outDir = mkdtempSync(join(tmpdir(), 'philly-local-budget-'));
const dir = 'artifacts/browser/budget';
mkdirSync(dir, { recursive: true });

async function measure(url: string, fallback: boolean) {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' || /validation error|shader error/i.test(msg.text()))
        errors.push(msg.text());
    });
    if (fallback)
      await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
    await page.goto(url);
    // Use a trusted gesture to unlock audio, then leave the page alone.
    await page.locator('#canvas-root canvas').waitFor();
    await page.mouse.click(640, 360);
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
    const percentile = (fraction: number) => ordered[Math.ceil(fraction * ordered.length) - 1]!;
    const peak = (field: string) => column(field).reduce((a, b) => Math.max(a, b));
    const elapsedSec = times.reduce((s, n) => s + n, 0) / 1000;
    const report = {
      ...meta,
      browser: browser.version(),
      frames: rows.length,
      elapsedSec,
      meanFps: rows.length / elapsedSec,
      over17Ms: times.filter((t) => t > 17).length,
      over33Ms: times.filter((t) => t > 33.4).length,
      p50Ms: percentile(0.5),
      p95Ms: percentile(0.95),
      p99Ms: percentile(0.99),
      over500Ms: times.filter((t) => t > 500).length,
      worstFrame: rows[times.indexOf(percentile(1))],
      peakCalls: peak('drawCalls'),
      peakTriangles: peak('triangles'),
      scales: [...new Set(column('drs').map((s) => Math.round(100 * s)))],
      fields,
      errors,
    };
    console.log(report);
    const file = dir + (fallback ? '/webgl2' : '/default');
    writeFileSync(file + '.json', JSON.stringify(report, null, 2));
    writeFileSync(
      file + '.csv',
      [fields.join(','), ...rows.map((r) => r.join(','))].join('\n') + '\n',
    );
    assert.deepEqual(errors, []);
    assert.equal(report.stage, 'evening_rush');
    assert.equal(report.poseChanges, 0);
    assert(fallback ? report.backend.includes('WebGL2') : report.backend === 'WebGPU');
    assert(report.elapsedSec >= 179.9, 'Incomplete three-minute sample');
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
        name: 'philly-local-budget',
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
