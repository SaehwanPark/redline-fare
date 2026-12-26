import { createServer } from 'vite';
import { chromium, type JSHandle } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { hash } from '../../mountain/site';
import { boards } from '../boards';
import type { player, Variant } from './player';

const stage = process.argv[2] ?? 'design';
const candidates: Record<string, Variant[]> = {
  redesign: ['anchor', 'slide'],
  implementation: ['orbit', 'spline'],
  design: ['arc', 'cut'],
  final: ['still', 'actual'],
};
const selected = candidates[stage];
assert(selected);
const to = join(process.env.DRIVE_VIEWS_DIR ?? 'artifacts/av/65b', stage);
const server = await createServer({
  cacheDir: 'node_modules/.vite-launch',
  optimizeDeps: { entries: ['dev/av/launch/player.ts'] },
  logLevel: 'error',
  server: { host: '127.0.0.1' },
});
await server.listen();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const id of ['r32', 'idr'] as const) {
    for (const option of selected) {
      const dir = join(to, option);
      mkdirSync(dir, { recursive: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(server.resolvedUrls!.local[0]! + 'dev/av/chase/index.html');
      const game: JSHandle<Awaited<ReturnType<typeof player>>> = await page.evaluateHandle(
        async ({ id, option, src }): ReturnType<typeof player> =>
          (await import(src)).player(id, option),
        { id, option, src: '/dev/av/launch/player.ts' },
      );
      const rows = [];
      for (const k of [0, 12, 25, 34, 42, 50, 54]) {
        const { data, mask } = await game.evaluate((g, n) => g.shot(n), k);
        const name = id + '-' + k;
        const matte = Buffer.from(mask, 'base64');
        writeFileSync(join(dir, name + '.png'), matte);
        const shot = await page.screenshot({ path: join(dir, name + '.jpg'), quality: 94 });
        rows.push({ ...data, k, name, image: hash(shot), mask: hash(matte) });
      }
      const { motion, backend } = await game.evaluate((g) => g.finish());
      const jump = Math.max(...motion.slice(1).map((m, i) => Math.abs(m[5]! - motion[i]![5]!)));
      console.log(
        id,
        option,
        rows.map((x) => x.span),
        Math.min(...rows.map((x) => x.gap)),
        jump,
      );
      writeFileSync(
        join(dir, id + '.json'),
        JSON.stringify({ id, backend, motion, jump, rows }) + '\n',
      );
      assert.deepEqual(errors, []);
      await page.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
await boards(
  join(to, 'comparison'),
  ['r32-0', 'r32-25', 'idr-12', 'idr-34', 'r32-42'].map((key, i) => ({
    refs: [
      [7, 6],
      [0, 3],
      [1, 2],
      [0, 4],
      [1, 6],
    ][i] as [number, number],
    samples: selected.map((c) => join(to, c, key + '.jpg')) as [string, string],
  })),
);
