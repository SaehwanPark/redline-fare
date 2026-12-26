import { createServer } from 'vite';
import { chromium, type JSHandle } from 'playwright';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { hash } from '../../mountain/site';
import { boards } from '../boards';
import type { studio, View } from './studio';
import type { road } from './road';
import { isCar } from '../../../src/shared/fleet';

const [id, stage, ...options] = process.argv.slice(2);
const base = process.env.DRIVE_VIEWS_DIR;
assert(base && isCar(id) && stage);
const gl = options.includes('--gl');
const choices = options.filter((item) => !item.startsWith('--'));
const dir = join(base, stage);
const files = new Map<string, Buffer>();
for (const name of choices)
  if (!['legacy', 'live', 'coupe'].includes(name))
    files.set('/study/' + name + '.glb', readFileSync(join(dir, name, id + '.glb')));
if (choices.includes('live'))
  files.set('/study/live.glb', readFileSync('public/av/cars/' + id + '.glb'));
if (choices.includes('coupe'))
  files.set('/study/coupe.glb', readFileSync('public/av/pilot/coupe.glb'));
const server = await createServer({
  cacheDir: 'node_modules/.vite-studio',
  logLevel: 'error',
  optimizeDeps: { entries: ['dev/av/cars/studio.ts', 'dev/av/cars/road.ts'] },
  server: { hmr: false, watch: null, host: '127.0.0.1' },
  plugins: [
    {
      name: 'car-study',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const file = files.get(req.url!);
          if (!file) return next();
          res.setHeader('content-type', 'model/gltf-binary');
          res.end(file);
        });
      },
    },
  ],
});
await server.listen();
const browser = await chromium.launch({ channel: 'chrome' });
const folder = (n: string) => join(dir, n + (gl ? '-gl' : ''));
let recorded: number[][] | undefined;
try {
  for (const name of choices) {
    const dst = folder(name);
    mkdirSync(dst, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text().slice(0, 275));
    });
    if (gl)
      await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
    await page.goto(server.resolvedUrls!.local[0]! + 'dev/av/chase/index.html');
    await page.evaluate(() => {
      const base = document.createElement('base');
      base.href = '/';
      document.head.append(base);
    });
    const file = name === 'legacy' ? '' : '/study/' + name + '.glb';
    const car = name === 'coupe' ? 'fr_coupe' : id;
    const lab: JSHandle<Awaited<ReturnType<typeof studio>>> = await page.evaluateHandle(
      async ({ car, file, gl, src }): ReturnType<typeof studio> =>
        (await import(src)).studio(car, file, gl),
      { car, file, gl, src: '/dev/av/cars/studio.ts' },
    );
    const photos: Record<string, string> = {};
    for (const view of [
      'front',
      'side',
      'back',
      'brake',
      'stripe',
      'outline',
      'nose',
      'turn',
    ] as View[]) {
      const data = Buffer.from(await lab.evaluate((l, v) => l.draw(v), view), 'base64');
      writeFileSync(join(dst, view + '.jpg'), data);
      photos[view] = hash(data);
    }
    await lab.evaluate((l) => l.dispose());
    const game: JSHandle<Awaited<ReturnType<typeof road>>> = await page.evaluateHandle(
      async ({ car, file, live, src }): ReturnType<typeof road> =>
        (await import(src)).road(car, file, live),
      { car, file, live: name === 'live' || name === 'coupe', src: '/dev/av/cars/road.ts' },
    );
    const rows = [];
    for (const label of [
      'launch',
      'grid',
      'road',
      'driver',
      'wide',
      'stop',
      'hood',
      'cockpit',
      'steer',
    ]) {
      const data = await game.evaluate((g, x) => g.shot(x), label);
      const bytes = await page.screenshot({ path: join(dst, label + '.jpg'), quality: 96 });
      photos[label] = hash(bytes);
      rows.push({ label, ...data });
      assert.equal(data.body, name !== 'legacy');
    }
    const { trace, shifts, backend } = await game.evaluate((g) => g.finish());
    if (name !== 'coupe') {
      if (recorded) assert.deepEqual(trace, recorded);
      recorded = trace;
    }
    assert.equal(backend, gl ? 'WebGPU→WebGL2' : 'WebGPU');
    assert.deepEqual(errors, []);
    writeFileSync(
      join(dst, 'shots.json.gz'),
      gzipSync(
        JSON.stringify({
          photos,
          rows,
          trace,
          shifts,
          backend,
          source: file && hash(files.get(file)!),
        }),
      ),
    );
    console.log(name, backend, trace.length, rows[2]!.speed, rows.at(-1)!.grounded);
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
if (choices.length === 2) {
  const labels = options.includes('--interior')
    ? ['driver', 'wide', 'cockpit', 'steer']
    : ['front', 'side', 'back', 'brake', 'road', 'stop'];
  await boards(
    join(dir, gl ? 'comparison-gl' : 'comparison'),
    labels.map((v, i) => ({
      refs: [
        [7, 6],
        [1, 3],
        [0, 6],
        [1, 2],
        [0, 3],
        [7, 2],
      ][i] as [number, number],
      samples: choices.map((c) => join(folder(c), v + '.jpg')) as [string, string],
    })),
  );
}
