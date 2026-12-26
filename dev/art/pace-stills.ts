import { graphicsError } from '../browser/graphics-errors';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { clips, segment } from '../browser/pace-driver';
import { sourceRevision } from '../headless/revision';
import { version } from '../../package.json';

const hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');

export async function paceStills(browser: Browser, base: string, dir: string) {
  const build = {
    revision: sourceRevision(),
    version,
    zip: hash(readFileSync('artifacts/drive-lets-drive-' + version + '.zip')),
  };
  const viewport = { width: 1280, height: 720 };
  const rows = [];
  for (const backend of ['WebGPU', 'WebGL2']) {
    for (const clip of clips) {
      const path = segment(clip);
      const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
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
        await page.goto(base + '?stills&pace=' + clip);
        await page.waitForFunction(() => !!window.measurePace);
        let first = 0;
        for (const metres of [0, 54, 108]) {
          const frame = Math.round((metres * 60 * 3.6) / path.speed);
          const { poses, ...sample } = await page.evaluate((i) => window.measurePace(i), frame);
          const { state, calls } = sample;
          if (metres === 0) first = state.tick;
          assert.equal(state.tick, first + 2 * frame);
          assert(Math.abs(state.travel - path.runIn - metres) < 1);
          assert(sample.backend.endsWith(backend));
          assert(calls > 0 && calls <= 100);
          const name = [clip, metres, backend.toLowerCase()].join('-');
          const png = await page.screenshot({ path: join(dir, name + '.png') });
          assert(png.length > 25000);
          const trajectory = hash(new Uint8Array(new Float64Array(poses).buffer));
          rows.push({ name, clip, metres, frame, trajectory, image: hash(png), ...sample });
          console.log(
            name,
            state.tick,
            state.kmh.toFixed(2),
            sample.fov.toFixed(2),
            sample.distance.toFixed(3),
            sample.flow.toFixed(3),
          );
        }
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
      }
    }
  }
  writeFileSync(
    join(dir, 'pace.json'),
    JSON.stringify({ build, viewport, chrome: browser.version(), rows }),
  );
}
