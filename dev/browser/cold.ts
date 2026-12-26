import { candidateRun } from '../art/served';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { preview } from 'vite';

interface Transfer {
  url: string;
  status: number;
  bytes: number;
  encoding: string;
}

async function measure(url: string, fallback: boolean, source: string) {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
      serviceWorkers: 'block',
    });
    const proof = candidateRun(page, url);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('requestfailed', (r) => errors.push(r.url() + ' ' + r.failure()?.errorText));
    const session = await page.context().newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.setCacheDisabled', { cacheDisabled: true });
    const log = new Map<string, Transfer>();
    session.on('Network.responseReceived', ({ requestId, response }) => {
      if (!response.url.startsWith('http')) return;
      assert(!response.fromDiskCache && !response.fromServiceWorker);
      const encoding = Object.entries(response.headers).find(
        ([key]) => key.toLowerCase() === 'content-encoding',
      );
      log.set(requestId, {
        url: response.url,
        status: response.status,
        bytes: 0,
        encoding: encoding?.[1] ?? 'identity',
      });
    });
    session.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
      const entry = log.get(requestId);
      if (entry) entry.bytes = encodedDataLength;
    });
    if (fallback)
      await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
    await page.goto(url);
    await page.locator('#canvas-root canvas').waitFor();
    await page.locator('.title-city,.title-drive').waitFor();
    await page.waitForLoadState('networkidle');
    const { backend, timingBytes, isolated } = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('#canvas-root canvas')!;
      const entries = [
        ...performance.getEntriesByType('navigation'),
        ...performance.getEntriesByType('resource'),
      ] as PerformanceResourceTiming[];
      return {
        backend: canvas.getContext('webgpu') ? 'WebGPU' : 'WebGL2',
        timingBytes: entries.reduce((total, r) => total + r.transferSize, 0),
        isolated: crossOriginIsolated,
      };
    });
    const assets = [...log.values()];
    const wireBytes = assets.reduce((total, x) => total + x.bytes, 0);
    const report = {
      candidate: await proof?.(),
      browser: browser.version(),
      backend,
      url,
      isolated,
      wireBytes,
      timingBytes,
      assets,
      errors,
    };
    const dir = process.env.REDLINE_COLD_DIR ?? 'artifacts/browser/cold';
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      dir + '/' + source + '-' + backend.toLowerCase() + '.json',
      JSON.stringify(report, null, 2) + '\n',
    );
    console.log(
      source,
      backend,
      assets.length,
      'responses,',
      wireBytes,
      'wire bytes,',
      timingBytes,
      'Resource Timing bytes',
    );
    assert.deepEqual(errors, []);
    assert.equal(backend, fallback ? 'WebGL2' : 'WebGPU');
    assert(
      assets.every(
        (x) => x.status === 200 && x.bytes > 0 && new URL(x.url).origin === new URL(url).origin,
      ),
    );
    assert(!assets.some((x) => x.url.includes('/audio/')), 'Radio should be lazy');
    assert(
      assets.some((x) => x.url.includes('vendor-rapier')) &&
        assets.some((x) => x.url.includes('vendor-three')),
    );
    assert(wireBytes > 0 && Math.max(wireBytes, timingBytes) <= 20_000_000);
  } finally {
    await browser.close();
  }
}

const remote = process.env.REDLINE_URL;
const server = remote
  ? null
  : await preview({
      build: { outDir: process.env.REDLINE_BUILD_DIR ?? 'dist' },
      preview: { host: '127.0.0.1', port: 0 },
    });
try {
  const url = remote ?? server?.resolvedUrls?.local[0];
  assert(url);
  for (const fallback of [false, true])
    await measure(url, fallback, remote ? 'published' : 'local');
} finally {
  await server?.close();
}
