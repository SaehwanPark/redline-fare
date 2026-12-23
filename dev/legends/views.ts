import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { legends, type Legend } from '../../src/shared/circuit/legends';
import assert from 'node:assert/strict';

// Published dimensions in millimetres. A missing datum is never treated as zero.
const references: Record<Legend, (number | null)[]> = {
  evo: [5078, 1900, 1050, null],
  one: [4756, 2010, 1261, 2720],
  idr: [5219, 2350, 979, 2850],
  gt2: [4549, 1880, 1297, 2453],
  gt3: [4572, 1900, 1322, 2457],
};
const server = await createServer({
  cacheDir: 'node_modules/.vite-legend-studio',
  optimizeDeps: { entries: ['dev/legends/showroom.ts'] },
  logLevel: 'error',
  server: { host: '127.0.0.1', hmr: false, port: 4381 },
});
await server.listen();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/view.html', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Track cars</title>' }),
  );
  await page.goto(server.resolvedUrls!.local[0] + 'view.html');
  const dir = 'artifacts/legends/views';
  mkdirSync(dir, { recursive: true });
  for (const car of legends) {
    if (process.argv[2] && !process.argv.includes(car)) continue;
    const { images, ...sizes } = await page.evaluate(
      async ([path, m]) => (await import(path!)).showroom(m),
      ['/dev/legends/showroom.ts', car],
    );
    const measured = [sizes.length, sizes.width, sizes.height, sizes.base];
    const error = references[car].map((mm, i) =>
      mm === null ? null : 100 * ((1000 * measured[i]) / mm - 1),
    );
    console.log(car, sizes, error);
    assert(error.every((d) => d === null || Math.abs(d) <= 2));
    sizes.error = error;
    writeFileSync(dir + '/' + car + '.json', JSON.stringify(sizes));
    for (const [i, src] of images.entries())
      writeFileSync(dir + '/' + car + i + '.webp', Buffer.from(src.split(',')[1], 'base64'));
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
