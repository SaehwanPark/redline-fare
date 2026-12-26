import { graphicsError } from '../browser/graphics-errors';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { sourceRevision } from '../headless/revision';
import { version } from '../../package.json';
import type {} from './wall-scene';

const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');

export async function wallStills(browser: Browser, url: string, dir: string) {
  const build = {
    version,
    revision: sourceRevision(),
    zip: sha(readFileSync('artifacts/drive-lets-drive-' + version + '.zip')),
  };
  const sessions = [];
  let reference;
  for (const backend of ['WebGPU', 'WebGL2']) {
    for (const mode of ['unlimited', 'default', 'reduced']) {
      const name = backend.toLowerCase() + '-' + mode;
      const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
        deviceScaleFactor: 1,
        reducedMotion: mode === 'reduced' ? 'reduce' : 'no-preference',
      });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
      });
      try {
        if (backend === 'WebGL2')
          await page.addInitScript(() =>
            Object.defineProperty(navigator, 'gpu', { value: undefined }),
          );
        await page.goto(url + '?' + mode);
        await page.waitForFunction(() => !!window.driveToWall);
        const rows = [];
        const images = [];
        for (const t of [192, 264, 296, 318, 408, 530, 596]) {
          const data = await page.evaluate((t) => window.driveToWall(t), t);
          assert.equal(data.rows.at(-1)!.tick, t);
          if (t >= 296) assert.equal(data.first, 296);
          rows.push(...data.rows);
          const png = await page.screenshot({ path: join(dir, name + '-' + t + '.png') });
          images.push({ tick: t, sha: sha(png) });
        }
        const state = rows.map(({ tick, position, rotation, speed, impulse }) => ({
          tick,
          position,
          rotation,
          speed,
          impulse,
        }));
        reference ??= state;
        assert.deepEqual(state, reference);
        const min = Math.min(...rows.map((r) => r.gap)),
          inside = rows.filter((r) => r.gap < 0).length;
        const lost = rows.filter((r) => r.lost || r.car > 1).length;
        console.log(name, 'inside', inside, 'min', min.toFixed(3), 'marker or car lost', lost);
        assert(
          rows.every(
            (r) => r.calls <= 100 && r.calls > 0 && r.scale === 1 && r.backend.endsWith(backend),
          ),
        );
        if (mode === 'unlimited') assert(inside > 0);
        else {
          assert(min >= 0.399 && lost === 0);
          if (mode === 'reduced') assert(rows.every((r) => r.fov === 64));
        }
        assert.deepEqual(errors, []);
        sessions.push({ name, images, rows });
      } finally {
        await page.close();
      }
    }
  }
  writeFileSync(
    join(dir, 'wall.json'),
    JSON.stringify({ build, chrome: browser.version(), sessions }),
  );
}
