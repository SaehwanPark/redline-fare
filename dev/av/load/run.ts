import { chromium, type Page } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { graphicsError } from '../../browser/graphics-errors';
import type { sound } from './sound';
import type { exercise } from './exercise';
import { boards } from '../boards';
import type { compare, Policy } from './compare';

const hear = process.argv.includes('--audio');
const check = process.argv.includes('--faults');
const root = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/av/64b';
mkdirSync(root, { recursive: true });
const server = await createServer({
  cacheDir: 'node_modules/.vite-load',
  optimizeDeps: { entries: ['dev/av/load/compare.ts', 'dev/av/load/exercise.ts'] },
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
  if (hear) {
    const frames = JSON.parse(readFileSync(join(root, 'gp.json'), 'utf8')) as number[][];
    await visit(false, async (page) => {
      const { tape } = await page.evaluate(
        async (src): ReturnType<typeof sound> => (await import(src)).sound('base', true),
        '/dev/av/load/sound.ts',
      );
      writeFileSync(join(root, 'direct.json'), JSON.stringify(tape));
      console.log('Direct mount end', tape.at(-1));
    });
    for (const kind of ['base', 'edge', 'response'] as const)
      await visit(false, async (page) => {
        const { tape, pcm } = await page.evaluate(
          async ({ src, kind }): ReturnType<typeof sound> => (await import(src)).sound(kind),
          { src: '/dev/av/load/sound.ts', kind },
        );
        assert.equal(tape.length * 2, frames.length);
        for (const [i, frame] of tape.entries()) {
          const row = frames[2 * i + 1]!;
          assert.deepEqual(
            [frame[0], frame[2], frame[3], frame[5]],
            [row[0], row[5], row[4], row[6]],
          );
        }
        reference ??= tape;
        assert.deepEqual(tape, reference);
        writeFileSync(join(root, kind + '.f32'), Buffer.from(pcm, 'base64'));
        writeFileSync(join(root, 'feedback.json'), JSON.stringify(tape));
      });
  } else if (check) {
    for (const gl of [false, true])
      await visit(gl, async (page) => {
        const { trace, captures, ...data } = await page.evaluate(
          async (src): ReturnType<typeof exercise> => (await import(src)).exercise(),
          '/dev/av/load/exercise.ts',
        );
        const route = gl ? 'gl' : 'gpu';
        console.log(route, data.backend, data.results.length, data.faults.length, data.lifetime[0]);
        assert.equal(data.backend, gl ? 'WebGPU→WebGL2' : 'WebGPU');
        reference ??= trace;
        assert.deepEqual(trace, reference);
        for (const row of data.results) {
          const baseline = data.results[0]!;
          for (const key of ['tick', 'gear', 'position', 'speed', 'brake'] as const)
            assert.deepEqual(row[key], baseline[key]);
        }
        for (const [name, encoded] of Object.entries(captures))
          writeFileSync(file(route, name), Buffer.from(encoded, 'base64'));
        writeFileSync(join(root, route + '.json'), JSON.stringify(data, null, 2) + '\n');
        writeFileSync(join(root, 'holdout.json'), JSON.stringify(trace));
      });
  } else
    for (const policy of ['warm', 'owner', 'staged', 'atomic', 'wrap', 'insert'] as Policy[])
      await visit(false, async (page) => {
        const data = await page.evaluate(
          async ({ src, policy }): ReturnType<typeof compare> =>
            (await import(src)).compare(policy),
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
if (check) {
  await boards(
    join(root, 'integration'),
    ['gpu', 'gl'].flatMap((route) =>
      ['404', 'flip'].map((bad, i) => ({
        refs: (i === 0 ? [0, 2] : [1, 6]) as [number, number],
        samples: [file(route, bad + '-brake'), file(route, bad + '-retry')] as [string, string],
      })),
    ),
  );
} else if (!hear) {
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
}
