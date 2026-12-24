import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Browser } from 'playwright';
import { parseSetup } from '../../src/shared/circuit/setup';
import { defaultBattle } from '../../src/shared/circuit/battle';
import { navigatorFor, waitFor } from '../legends/browser-input';
import { sourceRevision } from '../headless/revision';
import { productionSite } from '../browser/production';
import { battleTape } from './pad';
import { recordPage, writeAudio } from './recorder';
import { watch, click, playFrames } from './watch';
import { film, packageSound } from './film';

const previous = process.argv[2];
assert(previous, 'Specify the unpacked Phase 37 build first.');
const next = resolve(process.env.REDLINE_BUILD_DIR ?? 'dist');
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/duel/38';
mkdirSync(dir + '/evidence', { recursive: true });
const quick = process.argv.includes('--meters');
const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const tape = await battleTape(parseSetup({}), defaultBattle, 'Expert', 1.02, 4392, (game, u) => {
  // After the natural pass, carry the left wheels onto the striped kerb.
  const s = game.progress[0]!.distance;
  if (s > 745 && s < 810) u.steer = Math.min(1, u.steer + 1);
});
// On session entry the fixed-step accumulator takes the first 50 ms together.
const frames = tape.frames.slice(2);
const ranges: [number, number][] = [
  [248, 368],
  [1150, 1270],
  [1400, 1640],
  [1920, 2124],
];
const focus = [292, 294, 1189, 1551, 1962, 2022, 2040];
async function measure(
  browser: Browser,
  url: string,
  build: string,
  old: boolean,
  fallback: boolean,
  missing = false,
) {
  const renderer = fallback ? 'webgl2' : 'webgpu';
  const name = renderer + '-' + (old ? 'before' : missing ? 'missing' : 'after');
  const path = dir + '/' + name;
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors: string[] = [],
    requests: string[] = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.on('request', (req) => {
    if (req.url().includes('/audio/')) requests.push(new URL(req.url()).pathname);
  });
  try {
    const detach = await watch(page, url, build, fallback, 0);
    await recordPage(page, frames.length, true);
    if (missing)
      await page.route('**/audio/circuit-*.ogg', (route) =>
        route.fulfill(
          fallback
            ? { status: 200, body: 'bad stream', contentType: 'audio/ogg' }
            : { status: 404 },
        ),
      );
    await page.goto(url);
    await navigatorFor(page, 'analog').enter();
    await click(page, '.ct-battle');
    assert.equal(requests.length, 0);
    await click(page, '.ct-go');
    await waitFor(page, '.ct-live');
    await detach();
    await page.evaluate(() => {
      const { info } = window.duelAudio;
      window.zipSession!.sim.eventBus.subscribe((e) => {
        if (e.type === 'shift')
          info.events.push({
            frame: info.frame,
            tick: e.tick,
            old: e.previousGear,
            next: e.currentGear,
          });
      });
    });
    await page.waitForFunction(
      ({ old, missing }) => {
        const { loops, triggers } = window.duelAudio.info;
        return missing ? loops === 10 : old ? loops === 11 : loops === 13 && triggers === 1;
      },
      { old, missing },
      { polling: 30, timeout: 8000 },
    );
    const camera = quick || missing ? null : await film(page, path + '-video.mp4');
    const rows: ReturnType<typeof playFrames> = [];
    const stills = [];
    try {
      for (let i = 0; i < frames.length;) {
        const shot = camera && ranges.some(([a, b]) => i >= a && i < b);
        const end = shot
          ? i + 1
          : Math.min(
              frames.length,
              i + 24,
              ...ranges.filter(([a]) => !!camera && a > i).map(([a]) => a),
            );
        const data = await page.evaluate(playFrames, {
          pads: frames.slice(i, end).map((r) => r.pad),
          frame: i,
        });
        for (let j = 0; j < data.length; j++) {
          const row = data[j]!,
            ref = frames[i + j]!;
          for (const key of [
            'tick',
            'player',
            'opponent',
            'gear',
            'cue',
            'speed',
            'kerb',
            'contacts',
            'pass',
          ] as const)
            assert.equal(
              row[key],
              ref[key],
              name + ' ' + (i + j) + ' ' + key + ' ' + row[key] + ' vs ' + ref[key],
            );
          assert(row[renderer] > 0 && row[renderer] <= 100);
        }
        rows.push(...data);
        if (shot) {
          const jpg = await camera.take();
          if (focus.includes(i)) {
            writeFileSync(path + '-' + i + '.jpg', jpg);
            stills.push({ frame: i, tick: data[0]!.tick, hash: digest(jpg) });
          }
        }
        i = end;
      }
    } finally {
      await camera?.finish();
    }
    const { info, stats } = await writeAudio(page, path + '.pcm');
    if (camera) packageSound(path, ranges);
    const pathHash = digest(
      JSON.stringify(
        rows.map(({ x, y, z, player, opponent, gear, side, other }) => [
          x,
          y,
          z,
          player,
          opponent,
          gear,
          side,
          other,
        ]),
      ),
    );
    const gear = rows.flatMap((r, i) => (i && r.gear !== rows[i - 1]!.gear ? [i] : []));
    const nearest = rows.reduce(
      (j, r, i) =>
        Math.abs(r.player - r.opponent) < Math.abs(rows[j]!.player - rows[j]!.opponent) ? i : j,
      0,
    );
    const result = {
      revision: sourceRevision(),
      browser: browser.version(),
      renderer,
      old,
      missing,
      shown: rows.map((r) => Number(r.shown)),
      errors,
      requests,
      pathHash,
      padHash: digest(JSON.stringify(frames.map((r) => r.pad))),
      ranges,
      stills,
      info,
      stats,
      gear,
      nearest,
      cues: rows.map((r) => r.cue),
      kerbs: rows.map((r) => r.kerb),
      distance: rows.map((r) => Math.round(100 * (r.opponent - r.player))),
      side: rows.map((r) => Math.round(100 * (r.other - r.side))),
      voices: Math.max(...rows.map((r) => r.voices)),
      calls: Math.max(...rows.map((r) => r[renderer])),
      pass: rows.findIndex((r) => r.pass),
      contacts: rows.at(-1)!.contacts,
    };
    writeFileSync(dir + '/evidence/' + name + '.json', JSON.stringify(result));
    console.log(
      name,
      result.pathHash.slice(0, 10),
      result.calls,
      result.voices,
      gear,
      info.shifts,
      stats.map((c) => [
        c.first,
        Math.round(c.peak * 1e4) / 1e4,
        c.levels.indexOf(Math.max(...c.levels)),
      ]),
    );
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const old of [false, true]) {
    const build = old ? resolve(previous) : next;
    process.env.REDLINE_BUILD_DIR = build;
    const site = await productionSite();
    try {
      for (const fallback of [false, true]) {
        if (!process.argv.includes('--failures'))
          await measure(browser, site.url, build, old, fallback);
        if (!old) await measure(browser, site.url, build, old, fallback, true);
      }
    } finally {
      await site.close();
    }
  }
} finally {
  await browser.close();
}
