import { chromium } from 'playwright';
import { createServer } from 'vite';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { writeFileSync, existsSync } from 'node:fs';
import { graphicsError } from '../../browser/graphics-errors';
import { boards } from '../boards';
import type { display } from './display';

const args = process.argv.slice(2);
const [root, stage, a, b] = args;
assert(root && stage && a && b);
const guide = stage === 'design';
const gl = args.includes('--gl');
const server = await createServer({
  cacheDir: 'node_modules/.vite-author',
  optimizeDeps: { entries: ['dev/av/author/display.ts'] },
  logLevel: 'error',
  server: { host: '127.0.0.1', hmr: false },
});
await server.listen();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const candidate of [a, b]) {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
    });
    await page.route('**/lab/**', (request) => {
      const name = new URL(request.request().url()).pathname.slice(5);
      if (name === 'index.html')
        return request.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><title>Coachwork</title>',
        });
      assert(/^(?:contract.json|guide.json|coupe.glb|grade.glb)$/.test(name));
      const path = join(root, name === 'contract.json' ? '' : candidate, name);
      assert(existsSync(path), path);
      return request.fulfill({ path });
    });
    await page.goto(server.resolvedUrls!.local[0]! + 'lab/index.html');
    const { result, gpu } = await page.evaluate(
      async ({ path, guide, gl }): ReturnType<typeof display> =>
        (await import(path)).display(guide, gl),
      { path: '/dev/av/author/display.ts', guide, gl },
    );
    assert.equal(gpu, !gl);
    assert.deepEqual(errors, []);
    for (const [name, base64] of Object.entries(result)) {
      const bytes = Buffer.from(base64, 'base64');
      assert(bytes.length > 20000);
      writeFileSync(join(root, candidate, name + '.jpg'), bytes);
    }
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
await boards(
  join(root, stage),
  ['profile', 'front', 'brake', 'crest'].map((view, i) => ({
    refs: [
      [1, 6],
      [0, 2],
      [0, 5],
      [0, 3],
    ][i]! as [number, number],
    samples: [join(root, a, view + '.jpg'), join(root, b, view + '.jpg')],
  })),
);
