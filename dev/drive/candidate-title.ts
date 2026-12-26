import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { candidateRun } from '../art/served';
import { installDrawCounter } from '../browser/draw-calls';
import { folder, verifiedSite, viewport } from '../mountain/site';

const { manifest, serve } = verifiedSite();
const server = await serve();
const browser = await chromium.launch({ channel: 'chrome' });
const rows = [];
try {
  for (const gl of [false, true]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(installDrawCounter, gl);
    // No request interception or injected profile during the cold transfer.
    const proof = candidateRun(page, server.url);
    assert(proof);
    await page.goto(server.url);
    await page.locator('.title-city').waitFor();
    await page.locator('h1 img').evaluate((el) => (el as HTMLImageElement).decode());
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.title(), '운전하자운전');
    assert.match(await page.innerText('.title-trophies'), /0\s*\/90/);
    assert.equal(await page.locator('.title-routes button').count(), 4);
    assert(await page.evaluate((gl) => window.drawCount[gl ? 'webgl2' : 'webgpu'] > 0, gl));
    const name = gl ? 'gl' : 'gpu';
    await page.screenshot({ path: join(folder, 'fresh-' + name + '.jpg'), quality: 90 });
    const resources = await page.evaluate(() =>
      [
        ...performance.getEntriesByType('navigation'),
        ...performance.getEntriesByType('resource'),
      ].map((entry) => {
        const r = entry as PerformanceResourceTiming;
        return [
          new URL(r.name).pathname.slice(1) || 'index.html',
          r.transferSize,
          r.encodedBodySize,
          r.decodedBodySize,
        ] as const;
      }),
    );
    const total = resources.reduce((bytes, r) => bytes + r[1], 0);
    assert(total > 0 && total <= 20_000_000);
    const receipt = await proof();
    assert.equal(receipt.zip, manifest.zip);
    for (const [path, transfer, , decoded] of resources) {
      assert(!/^(circuits|audio)\/|^assets\/cockpit-/.test(path), path);
      assert(transfer > 0 && decoded === manifest.files[path]?.bytes, path);
    }
    assert.deepEqual(errors, []);
    rows.push({ name, resources, total, receipt, errors });
    console.log(name, resources.length, total);
    await page.close();
  }
  writeFileSync(join(folder, 'fresh.json.gz'), gzipSync(JSON.stringify(rows)));
} finally {
  await browser.close();
  await server.close();
}
