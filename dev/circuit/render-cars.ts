import { graphicsError } from '../browser/graphics-errors';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const server = await createServer({
  // The studio loads separately from the game. Scanning the game entry first
  // can load two Three.js instances and drop RoomEnvironment's PointLight.
  cacheDir: 'node_modules/.vite-circuit-studio',
  optimizeDeps: { entries: ['dev/circuit/studio.ts'] },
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
      if (
        m.type() === 'error' ||
        graphicsError.test(m.text()) ||
        /Multiple instances of Three\.js|Light node not found/.test(m.text())
      )
        errors.push(m.text());
    });
    await page.route('**/cars.html', (request) =>
      request.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Vehicle previews</title>',
      }),
    );
    await page.goto(server.resolvedUrls!.local[0]! + 'cars.html');
    const group = process.argv.includes('--sports')
      ? 'sports'
      : process.argv.includes('--legends')
        ? 'legends'
        : 'cars';
    const result = await page.evaluate(
      async ({ path, group }) => (await import(path)).studio(group),
      { path: '/dev/circuit/studio.ts', group },
    );
    assert.deepEqual(errors, []);
    assert(result.startsWith('data:image/webp;base64,'));
    const bytes = Buffer.from(result.split(',')[1], 'base64');
    assert(bytes.length > 1e4);
    const path = 'public/circuits/' + group + '.webp';
    if (process.argv.includes('--check')) {
      assert(bytes.equals(readFileSync(path)), 'Generated vehicle previews differ from ' + path);
    } else writeFileSync(path, bytes);
    console.log('Circuit menu vehicle previews', bytes.length, 'bytes');
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
