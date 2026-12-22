import { graphicsError } from '../browser/graphics-errors';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { sourceRevision } from '../headless/revision';
import type {} from './road-probe';
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/pavement';
mkdirSync(dir, { recursive: true });
const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 4179 } });
await server.listen();
try {
  const browser = await chromium.launch({ channel: 'chrome' });
  const results = [];
  const errors: string[] = [];
  try {
    for (const fallback of [false, true]) {
      const page = await browser.newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
      });
      await page.goto(server.resolvedUrls!.local[0]! + 'dev/art/pavement.html');
      await page.waitForFunction(() => !!window.studyRoad);
      for (const item of await page.evaluate((f) => window.studyRoad(f), fallback)) {
        results.push(item);
        console.log(
          JSON.stringify({
            ...item,
            crossings: item.crossings.length,
            height: Math.max(...item.crossings.map((c) => c.height)),
          }),
        );
      }
      await page.close();
    }
    writeFileSync(
      join(dir, 'pavement.json'),
      JSON.stringify({ revision: sourceRevision(), chrome: browser.version(), results }),
    );
    assert.deepEqual(errors, []);
    assert(results.every((r) => Number.isFinite(r.max) && r.wrong === 0 && r.fixtures.count === 0));
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
