import { createServer } from 'vite';
import { chromium, type JSHandle } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { hash } from '../../mountain/site';
import { boards } from '../boards';
import type { route, Scene } from './route';

const [stage, ...args] = process.argv.slice(2);
assert(stage);
const to = join(process.env.DRIVE_VIEWS_DIR ?? 'artifacts/av/65b', stage);
const gl = args.includes('--gl');
const selected = args.filter((x) => !x.startsWith('--')) as Scene[];
const keys = selected.length ? selected : (['summit', 'night', 'gp', 'city'] as const);
const server = await createServer({
  cacheDir: 'node_modules/.vite-sight',
  optimizeDeps: { entries: ['dev/av/sight/route.ts'] },
  logLevel: 'error',
  server: { hmr: false, watch: null, host: '127.0.0.1' },
});
await server.listen();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const kind of keys) {
    const dir = join(to, kind);
    mkdirSync(dir, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text().slice(-450));
    });
    if (gl)
      await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
    await page.goto(server.resolvedUrls!.local[0]! + 'dev/av/chase/index.html');
    const game: JSHandle<Awaited<ReturnType<typeof route>>> = await page.evaluateHandle(
      async ({ kind, stage, src }): ReturnType<typeof route> =>
        (await import(src)).route(kind, stage),
      { kind, stage, src: '/dev/av/sight/route.ts' },
    );
    const rows: ReturnType<Awaited<ReturnType<typeof route>>['update']>[] = [];
    const photos = [];
    const seen = new Set<string>();
    for (;;) {
      const d = await game.evaluate((g) => g.update());
      rows.push(d);
      if (stage.startsWith('views')) {
        if (d.tick < { summit: 1312, night: 150, gp: 498, city: 450 }[kind]) {
          assert(!d.done);
          continue;
        }
        for (const mode of ['hood', 'cockpit', 'rear', 'chase'] as const) {
          const data = await game.evaluate((g, m) => g.switchView(m), mode);
          assert.equal(data.body, mode !== 'cockpit');
          assert.equal(data.cabin, mode === 'cockpit');
          const file = mode + '-' + d.tick + '.jpg';
          const bytes = await page.screenshot({ path: join(dir, file), quality: 94 });
          photos.push({ tick: d.tick, file, hash: hash(bytes), ...data });
          const { left, right, bar } = data.visible;
          console.log(kind, d.tick, mode, data.fov, left, right, bar);
        }
        break;
      }
      const tags: string[] = [];
      for (const opt of ['far', 'near'] as const) {
        const m = d[opt],
          count = m.left + m.right;
        for (const [name, met] of Object.entries({
          visible:
            kind === 'night'
              ? d.lit && m.left >= 2 && m.right >= 2
              : count >= (kind === 'gp' ? 12 : 3),
          large: kind === 'gp' && count >= 72,
          bar: kind === 'city' && m.bar >= 8,
          early: kind === 'summit' && d.j >= 2622,
          approach: kind === 'summit' && d.j >= 2645,
          late: kind === 'summit' && d.j >= 2661,
          brake: d.brake > 0,
          mid: kind === 'city' && d.tick >= 375,
          end: d.done,
        })) {
          if (!met || seen.has(name + opt)) continue;
          seen.add(name + opt);
          tags.push(name + opt);
        }
      }
      if (stage === 'debug' && tags.length)
        writeFileSync(
          join(dir, 'raw-' + d.tick + '.png'),
          Buffer.from(await game.evaluate((g) => g.test()), 'base64'),
        );
      if (stage === 'debug' && tags.length)
        writeFileSync(
          join(dir, 'black-' + d.tick + '.png'),
          Buffer.from(await game.evaluate((g) => g.black()), 'base64'),
        );
      if (tags.length) {
        for (const opt of ['far', 'near'] as const) {
          const eye = await game.evaluate((g, n) => g.shot(n), opt === 'near');
          const file = opt + '-' + d.tick + '.jpg';
          const shot = await page.screenshot({ path: join(dir, file), quality: 94 });
          photos.push({ tick: d.tick, file, hash: hash(shot), tags, ...eye });
        }
        console.log(
          kind,
          d.tick,
          d.j,
          tags,
          d.far.left + d.far.right,
          d.near.left + d.near.right,
          d.far.bar,
          d.near.bar,
          d.gap,
        );
      }
      if (d.done) break;
    }
    const { frames, shifts, backend } = await game.evaluate((g) => g.finish());
    assert.deepEqual(errors, []);
    assert.equal(backend, gl ? 'WebGPU→WebGL2' : 'WebGPU');
    writeFileSync(
      join(dir, 'samples.json.gz'),
      gzipSync(Buffer.from(JSON.stringify({ rows, frames, shifts, photos, backend }))),
    );
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
if (!selected.length && !stage.startsWith('views')) {
  const { readFileSync } = await import('node:fs');
  const { gunzipSync } = await import('node:zlib');
  await boards(
    join(to, 'comparison'),
    keys.map((kind, i) => {
      const dir = join(to, kind);
      const { photos } = JSON.parse(
        gunzipSync(readFileSync(join(dir, 'samples.json.gz'))).toString(),
      );
      const tick =
        photos.find((p: { tags: string[] }) =>
          p.tags.includes(['approachnear', 'visiblenear', 'brakenear', 'midnear'][i]!),
        )?.tick ?? photos[0].tick;
      return {
        refs: [
          [0, 3],
          [1, 2],
          [0, 4],
          [7, 6],
        ][i] as [number, number],
        samples: [join(dir, 'far-' + tick + '.jpg'), join(dir, 'near-' + tick + '.jpg')],
      };
    }),
  );
}
