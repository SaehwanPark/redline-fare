import { createServer } from 'vite';
import { chromium, type JSHandle } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { hash } from '../../mountain/site';
import { graphicsError } from '../../browser/graphics-errors';
import { boards } from '../boards';
import type { travel, Model } from './travel';
import type { Option } from './view';

const [stage, ...args] = process.argv.slice(2);
assert(stage);
const gl = args.includes('--gl');
const root = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/av/65a';
const to = join(root, stage + (gl ? '-gl' : ''));
const options: Record<string, Option[]> = {
  design: ['fixed', 'aligned'],
  redesign: ['road', 'horizon'],
  implementation: ['optical', 'support'],
  baseline: ['far'],
  final: ['far', 'near'],
  hill: ['far', 'near'],
};
const hill = stage === 'hill';
const selected = options[stage];
assert(selected);
const folder = (option: string) => join(to, option);
const server = await createServer({
  cacheDir: 'node_modules/.vite-chase',
  optimizeDeps: { entries: ['dev/av/chase/travel.ts'] },
  logLevel: 'error',
  server: { host: '127.0.0.1' },
});
await server.listen();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const id of (hill ? ['r32', 'ae86'] : ['r32', 'nsx', 'ae86', 'idr']) as Model[]) {
    let reference: string | undefined;
    for (const option of selected as Option[]) {
      const dir = folder(option);
      mkdirSync(dir, { recursive: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      const errors: string[] = [];
      if (hill) await page.emulateMedia({ reducedMotion: 'reduce' });
      if (gl)
        await page.addInitScript(() =>
          Object.defineProperty(navigator, 'gpu', { value: undefined }),
        );
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error' || graphicsError.test(m.text())) {
          console.error(m.text());
          errors.push(m.text());
        }
      });
      await page.goto(server.resolvedUrls!.local[0]! + 'dev/av/chase/index.html');
      const game: JSHandle<Awaited<ReturnType<typeof travel>>> = await page.evaluateHandle(
        async ({ id, option, src, key }): ReturnType<typeof travel> =>
          (await import(src))[key](id, option),
        {
          id,
          option,
          key: hill ? 'hill' : 'travel',
          src: hill ? '/dev/av/chase/hill.ts' : '/dev/av/chase/travel.ts',
        },
      );
      const rows = [];
      for (const speed of hill ? [60, 444, 762] : [0, 100, 150, -80]) {
        const { data, mask } = await game.evaluate((g, s) => g.advance(s), speed);
        const name = id + '-' + speed;
        const matte = Buffer.from(mask, 'base64');
        writeFileSync(join(dir, name + '.png'), matte);
        const shot = await page.screenshot({ path: join(dir, name + '.jpg'), quality: 94 });
        rows.push({ ...data, name, image: hash(shot), mask: hash(matte) });
      }
      const { trace, shifts, backend } = await game.evaluate((g) => g.finish());
      const packed = Buffer.from(JSON.stringify(trace));
      reference ??= hash(packed);
      assert.equal(hash(packed), reference);
      writeFileSync(join(dir, id + '.json.gz'), gzipSync(packed));
      writeFileSync(
        join(dir, id + '.json'),
        JSON.stringify({ id, backend, trace: reference, shifts, rows }, null, 2) + '\n',
      );
      console.log(
        id,
        option,
        rows.map((d) => [d.span, Number(d.percent.toFixed(1)), d.gap, d.center, d.tail]),
      );
      assert.equal(backend, gl ? 'WebGPU→WebGL2' : 'WebGPU');
      assert.deepEqual(errors, []);
      await page.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
if (selected.length === 2)
  await boards(
    join(to, 'comparison'),
    (hill
      ? ['r32-60', 'ae86-444', 'ae86-762']
      : ['r32-100', 'nsx-150', 'ae86-100', 'idr-0', 'idr--80']
    ).map((key, i) => ({
      refs: (hill
        ? [
            [0, 2],
            [1, 5],
            [0, 3],
          ]
        : [
            [0, 3],
            [1, 4],
            [0, 6],
            [0, 5],
            [1, 3],
          ])[i] as [number, number],
      samples: selected.map((o) => join(folder(o), key + '.jpg')) as [string, string],
    })),
  );
