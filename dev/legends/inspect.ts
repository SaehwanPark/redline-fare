import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { withPreview } from '../circuit/preview';
import { inspect } from '../art/open-circuit';
import { legends } from '../../src/shared/circuit/legends';
import type {} from './film';

const car = legends.find((k) => k === process.argv[2]);
assert(car);
process.env.REDLINE_LEGEND = car;
const dir = (process.env.REDLINE_VIEWS_DIR ?? 'artifacts/legends/views') + '/' + car;
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  await withPreview(async (url) => {
    for (const backend of ['webgpu', 'webgl2'])
      for (const night of [false, true]) {
        const prefix = dir + '/' + backend + '-' + (night ? 'night' : 'day');
        await inspect(
          browser,
          url,
          backend,
          'north',
          night,
          async (page) => {
            if (!night) {
              const { pcm, cues, levels, ...sound } = await page.evaluate(() =>
                window.legendProbe.recording(),
              );
              console.log(car, backend, sound);
              writeFileSync(prefix + '.f32', Buffer.from(pcm, 'base64'));
              writeFileSync(prefix + '.audio.json.gz', gzipSync(JSON.stringify({ cues, levels })));
              writeFileSync(
                prefix + '.sound.json',
                JSON.stringify({
                  ...sound,
                  peakRpm: Math.max(...cues.map((c) => c[3]!)),
                  peakSpeed: Math.max(...cues.map((c) => c[1]!)),
                  idle: levels.at(-1),
                }),
              );
            }
            const results = [];
            for (const s of [4720, 4824, 4887, 11812, 11905, 19107]) {
              await page.evaluate((s) => window.legendProbe.position(s), s);
              for (const hood of [false, true]) {
                const r = await page.evaluate((h) => window.legendProbe.shot(h), hood);
                results.push(r);
                assert(r.model === car && r.backendName.toLowerCase().endsWith(backend));
                if (s === 4824 || s === 19107)
                  await page.screenshot({
                    path: prefix + '-' + s + '-' + (hood ? 'hood' : 'chase') + '.png',
                  });
              }
            }
            const wing = await page.evaluate(() => window.legendProbe.wing());
            if (car === 'idr' || car === 'one' || car === 'evo') {
              assert(wing.length === 4 && results.every((s) => s.wing && s.wing[0] === s.wing[1]));
              writeFileSync(prefix + '.wing.json', JSON.stringify(wing));
            }
            if (car === 'evo') {
              const ghosts = [];
              for (const s of [19107, 19800, 20350, 20405]) {
                await page.evaluate((s) => window.legendProbe.pursuit(s), s);
                for (const hood of [false, true]) {
                  const frame = prefix + '-pursuit-' + s + '-' + (hood ? 'hood' : 'chase');
                  const r = await page.evaluate((h) => window.legendProbe.shot(h), hood);
                  await page.screenshot({ path: frame + '.png' });
                  const off = await page.evaluate((h) => window.legendProbe.shot(h, true), hood);
                  await page.screenshot({ path: frame + '-off.png' });
                  assert(!off.ghost && off.tick === r.tick);
                  assert.deepEqual(off.eye, r.eye);
                  ghosts.push(r);
                  console.log(
                    'pursuit',
                    s,
                    hood,
                    Math.round(r.speed),
                    r.ghost?.distance,
                    r.ghost?.outside,
                    r.ghost?.blocked,
                    r.inside.map((n) => n.blocked),
                  );
                }
              }
              writeFileSync(prefix + '.ghost.json', JSON.stringify(ghosts));
            }
            const boards = results.flatMap((r) => r.inside),
              min = Math.min(...results.map((r) => r.minClearance)),
              max = Math.max(...results.map((r) => r.maxGap));
            console.log(prefix, {
              boards: boards.length,
              min,
              max,
              obstructions: boards.filter((b) => b.blocked || b.hud).length,
            });
            writeFileSync(prefix + '.json', JSON.stringify(results, null, 2));
            assert(results.every((r) => r.drawCalls <= 100 && r.patch === 4));
            assert(
              boards.length && min >= 0 && max < 0.001 && boards.every((b) => !b.blocked && !b.hud),
            );
          },
          'art',
        );
      }
  }, true);
} finally {
  await browser.close();
}
