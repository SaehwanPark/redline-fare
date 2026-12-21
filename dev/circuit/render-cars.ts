import { createServer } from 'vite';
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const server = await createServer({
  logLevel: 'error',
  server: { hmr: false, host: '127.0.0.1', port: 4381 },
});
await server.listen();
try {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.route('**/cars.html', (request) =>
      request.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Vehicle previews</title>',
      }),
    );
    await page.goto(server.resolvedUrls!.local[0]! + 'cars.html');
    const result = await page.evaluate(
      async (path) => (await import(path)).studio(),
      '/dev/circuit/studio.ts',
    );
    assert.deepEqual(errors, []);
    assert(result.startsWith('data:image/webp;base64,'));
    const bytes = Buffer.from(result.split(',')[1], 'base64');
    assert(bytes.length > 1e4);
    writeFileSync('public/circuits/cars.webp', bytes);
    console.log('Circuit menu vehicle previews', bytes.length, 'bytes');
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
