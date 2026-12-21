import { chromium } from 'playwright';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { withPreview } from '../circuit/preview';
import { sourceRevision } from '../headless/revision';
import { inspect } from './open-circuit';
import { parseTrack } from '../../src/shared/circuit/track';
import { historicSpans } from '../../src/renderer/circuit-location';
import type {} from '../circuit/film-probe';
import type {} from './portal-probe';

const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/portals';
const compare = process.env.REDLINE_COMPARE_DIR;
mkdirSync(dir, { recursive: true });
const names: string[] = [];
const stamp = sourceRevision();
await withPreview(async (url) => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const backend of ['webgpu', 'webgl2'])
      for (const track of ['north', 'south'] as const) {
        const source = readFileSync('public/circuits/' + track + '.json');
        const stations = parseTrack(JSON.parse(source.toString()), track).points;
        const pack = createHash('sha256').update(source).digest('hex');
        for (const night of [false, true]) {
          const id = track + '-' + (night ? 'night' : 'day') + '-' + backend;
          if (process.argv.includes('--one') && id !== 'north-night-webgpu') continue;
          await inspect(
            browser,
            url,
            backend,
            track,
            night,
            async (page) => {
              const rows = [];
              for (const index of track === 'south' ? historicSpans : [5925]) {
                const s = stations[index]!.s,
                  exit = track === 'north' ? stations[5955]!.s : s;
                if (index !== 1961)
                  await page.evaluate((s) => window.circuitFootage.prepare(1, s - 79, 60), s);
                const positions =
                  track === 'south'
                    ? [s - 31, s, s + 6, s + 19]
                    : [s - 31, s, s + 8, (s + exit) / 2, exit - 17, exit, exit + 16];
                for (const at of positions) {
                  const key = id + '-' + index + '-' + Math.round(at);
                  const state = await page.evaluate(async (at) => {
                    window.circuitFootage.advance(at);
                    await new Promise(requestAnimationFrame);
                    return window.circuitFootage.still();
                  }, at);
                  assert(state.backend.toLowerCase().endsWith(backend));
                  assert(Math.abs(state.s - at) < 1);
                  const light = await page.evaluate(() => window.artPortal());
                  await page.screenshot({ path: join(dir, key + '.png') });
                  const row = { key, state, light };
                  rows.push(row);
                  assert(
                    light.road > 8 &&
                      light.guide > 20 &&
                      light.black < 0.05 &&
                      light.clipped < 0.02 &&
                      light.contrast > 5,
                    JSON.stringify(row),
                  );
                }
              }
              const report = { stamp, pack, id, chrome: browser.version(), rows };
              writeFileSync(join(dir, id + '.portal.json'), JSON.stringify(report));
              for (const [i, b] of rows.entries()) {
                if (!compare) continue;
                const old = JSON.parse(
                  readFileSync(join(compare, id + '.portal.json'), 'utf8'),
                ) as typeof report;
                assert.equal(old.pack, pack);
                assert.equal(old.chrome, browser.version());
                const a = old.rows[i]!;
                assert.equal(a.key, b.key);
                assert.deepEqual(a.state, b.state);
                if (
                  b.light.contrast + 1 < a.light.contrast * 0.9 ||
                  b.light.guide < a.light.guide * 0.9
                ) {
                  names.push(b.key);
                  console.log(b.key, a.light, b.light);
                }
              }
              console.log(
                id,
                rows.length,
                Math.min(...rows.map((r) => r.light.road)),
                Math.min(...rows.map((r) => r.light.contrast)),
              );
            },
            'portal',
          );
        }
      }
    assert.deepEqual(names, [], 'Guide lost at a portal');
  } finally {
    await browser.close();
  }
}, true);
