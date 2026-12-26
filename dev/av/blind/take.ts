import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { fleet } from '../../../src/shared/fleet';
import { hash } from '../../mountain/site';
import { graphicsError } from '../../browser/graphics-errors';
import type { booth } from './booth';

const server = await createServer({
  cacheDir: 'node_modules/.vite-av-booth',
  optimizeDeps: { entries: ['dev/av/blind/booth.ts'] },
  logLevel: 'error',
  server: { hmr: false, host: '127.0.0.1' },
});
const root = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/av/63b/booth';
const key = readFileSync('dev/av/blind/key.json');
assert.deepEqual(Object.keys(JSON.parse(key.toString())).sort(), [...fleet].sort());
await server.listen();
try {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
    });
    await page.route('**/booth.html', (req) =>
      req.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Studio</title>' }),
    );
    await page.goto(server.resolvedUrls!.local[0]! + 'booth.html');
    const studio = await page.evaluateHandle(
      async (path): ReturnType<typeof booth> => (await import(path)).booth(),
      '/dev/av/blind/booth.ts',
    );
    const register = [];
    for (const id of fleet) {
      const sample = await studio.evaluate((b, id) => b.sample(id), id);
      assert.equal(sample.id, id);
      const folder = join(root, id);
      mkdirSync(folder, { recursive: true });
      const files: Record<string, string> = {};
      for (const [name, data] of Object.entries({ ...sample.views, pcm: sample.pcm })) {
        const bytes = Buffer.from(data, 'base64');
        files[name] = hash(bytes);
        writeFileSync(join(folder, name === 'pcm' ? 'stereo.f32' : name + '.png'), bytes);
      }
      register.push({ id, files, blocked: sample.blocked, trace: sample.trace });
      console.log(id, sample.trace.at(-1)?.slice(0, 3));
    }
    await studio.evaluate((b) => b.dispose());
    assert.deepEqual(errors, []);
    writeFileSync(
      join(root, 'index.json'),
      JSON.stringify({ key: hash(key), register, chrome: browser.version() }),
    );
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
