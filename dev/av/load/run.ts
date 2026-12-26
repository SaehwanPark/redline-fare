import { chromium, type Page } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { graphicsError } from '../../browser/graphics-errors';
import { boards } from '../boards';
import type { compare, Policy } from './compare';

const root = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/av/64b';
mkdirSync(root, { recursive: true });
const server = await createServer({
  cacheDir: 'node_modules/.vite-load',
  optimizeDeps: { entries: ['dev/av/load/compare.ts'] },
  logLevel: 'error',
  server: { host: '127.0.0.1', hmr: false },
});
await server.listen();
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--autoplay-policy=no-user-gesture-required'],
});
async function visit(gl: boolean, run: (page: Page) => Promise<void>) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const failures: string[] = [];
  try {
    if (gl)
      await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
    page.on('pageerror', (e) => {
      failures.push(e.message);
      console.error(e.message);
    });
    page.on('console', (m) => {
      if (m.type() === 'error' || graphicsError.test(m.text())) {
        failures.push(m.text());
        console.error(m.text());
      }
    });
    page.on('response', (r) => {
      if (!r.ok() && r.status() !== 304) console.log(r.status(), r.url());
    });
    await page.route('**/load.html', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><style>body{margin:0}main{width:100vw;height:100vh}</style><main></main>',
      }),
    );
    await page.goto(server.resolvedUrls!.local[0]! + 'load.html');
    await run(page);
    assert.deepEqual(failures, []);
  } finally {
    await page.close();
  }
}
const file = (policy: string, stage: string) => join(root, policy + '-' + stage + '.jpg');
try {
  let reference: number[][] | undefined;
  for (const policy of ['warm', 'owner', 'staged', 'atomic', 'wrap', 'insert'] as Policy[])
    await visit(false, async (page) => {
      const data = await page.evaluate(
        async ({ src, policy }): ReturnType<typeof compare> => (await import(src)).compare(policy),
        { src: '/dev/av/load/compare.ts', policy },
      );
      console.log(policy, data.backend, data.trace.at(-1));
      assert.equal(data.backend, 'WebGPU');
      reference ??= data.trace;
      assert.deepEqual(data.trace, reference);
      writeFileSync(join(root, 'gp.json'), JSON.stringify(reference));
      for (const [name, encoded] of Object.entries(data.captures)) {
        const bytes = Buffer.from(encoded, 'base64');
        assert(bytes.length > 20000);
        writeFileSync(file(policy, name), bytes);
      }
    });
} finally {
  await browser.close();
  await server.close();
}
await boards(join(root, 'design'), [
  { refs: [0, 2], samples: [file('warm', 'start'), file('owner', 'start')] },
]);
await boards(
  join(root, 'implementation'),
  ['roll', 'brake'].map((name, i) => ({
    refs: i === 0 ? [1, 6] : [0, 5],
    samples: [file('staged', name), file('atomic', name)],
  })),
);
await boards(
  join(root, 'correction'),
  ['start', 'brake'].map((name, i) => ({
    refs: i === 0 ? [0, 2] : [1, 5],
    samples: [file('wrap', name), file('insert', name)],
  })),
);
