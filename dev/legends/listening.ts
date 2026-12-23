import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { SETTINGS_KEY } from '../../src/settings-store';
import { legends, type Legend } from '../../src/shared/circuit/legends';
import { DRIVE_VOICES } from '../../src/audio/drive-sound';
import { TRAFFIC_VOICES } from '../../src/audio/traffic-sound';
import { CUE_VOICES } from '../../src/audio/cues';
import { installDrawCounter } from '../browser/draw-calls';
import { installMeter } from './native-observer';
import { withRelease, auditPage } from './release-site';
import { listeningTape } from './listening-tape';
import { listenToRates, listen } from './listening-observer';
import { hash } from './inputs';

type Report = Awaited<ReturnType<ReturnType<typeof listen>['result']>>;
type Row = Report['rows'][number];
type Tape = Awaited<ReturnType<typeof listeningTape>>;

function checkRates(car: Legend, r: Row) {
  const order = Math.max(28, (r.rpm * (r.cylinders || 4)) / 120);
  const bands = car === 'evo' ? [92, 184] : car === 'one' ? [144, 240] : [32, 88, 156, 224];
  const axle = Math.max(0.025, Math.min(8, r.motor / 6300));
  const expected =
    car === 'idr'
      ? [Math.min(3.5, axle), Math.min(3.5, axle), Math.min(3.5, axle)]
      : [
          ...(bands.length === 2
            ? [axle, car === 'evo' ? 0.52 + 1.88 * r.boost : 0.42 + 1.63 * r.boost]
            : []),
          ...bands.map((hz) => Math.max(0.31, Math.min(3.4, order / hz))),
        ];
  assert.equal(r.rateTick, r.tick);
  for (const [i, value] of expected.entries())
    assert(Math.abs(r.rates[i]! - value) < 1e-6, JSON.stringify({ car, expected, r }));
}

function summary(t: Tape, { size, rate, rows }: Report) {
  const level = (r: Row) => Math.min(...r.levels.map((v) => v.rms));
  const stats = (frames: Row[]) => {
    assert(frames.length > 5);
    return {
      frames: frames.length,
      low: Math.min(...frames.map(level)),
      high: Math.max(...frames.map(level)),
      speed: Math.max(...frames.map((r) => r.speed)),
      rpm: Math.max(...frames.map((r) => r.rpm)),
      motor: Math.max(...frames.map((r) => r.motor)),
      regen: Math.max(...frames.map((r) => r.regen)),
    };
  };
  const paused = rows.filter((r) => r.paused);
  assert(paused.length > 10);
  const stop = paused[0]!,
    end = paused.at(-1)!;
  assert.equal(stop.tick, end.tick);
  assert(stop.speed > 10 && end.at - stop.at > 0.4);
  const live = rows.filter((r) => !r.paused && (r.at < stop.at || r.at > end.at + 0.22));
  const quiet = paused.filter((r) => r.at > stop.at + 0.32);
  const gap = Math.max(...rows.slice(1).map((r, i) => (r.at - rows[i]!.at) * rate));
  assert(gap <= size, 'Incomplete audio window ' + gap);
  const peak = Math.max(...rows.flatMap((r) => r.levels.map((v) => v.peak)));
  assert(peak > 0 && peak < 1);
  for (const r of rows) {
    assert.equal(r.sources, DRIVE_VOICES + TRAFFIC_VOICES);
    assert.equal(r.tones, CUE_VOICES);
  }
  for (const r of live) checkRates(t.car, r);
  const missing = live.filter((r) => r.speed > 10 && level(r) < 1e-5).length;
  const pause = stats(quiet),
    idle = stats(live.filter((r) => r.tick > t.rest + 240));
  assert.equal(missing, 0);
  assert(pause.high < 1e-5 && idle.speed < 1);
  assert(t.car === 'idr' ? idle.high < 1e-5 : idle.low > 1e-5);
  return {
    rate,
    size,
    gap,
    peak,
    missing,
    frames: rows.length,
    matched: live.length,
    sources: stop.sources,
    tones: stop.tones,
    pausedAt: stop.tick,
    pull: stats(live.filter((r) => r.tick < t.coast && r.speed > 10)),
    coast: stats(live.filter((r) => r.tick >= t.coast && r.tick < t.brake)),
    braking: stats(live.filter((r) => r.tick >= t.brake && r.speed > 10)),
    pause,
    idle,
  };
}

await withRelease(async (release, browser, url) => {
  const dir = join(release.root, 'listening');
  mkdirSync(dir, { recursive: true });
  for (const car of legends) {
    const t = await listeningTape(car);
    for (const fallback of [false, true]) {
      const backend = fallback ? 'webgl2' : 'webgpu';
      const prefix = join(dir, car + '-' + backend);
      if (process.argv.includes('--resume') && existsSync(prefix + '.json')) {
        const saved = JSON.parse(readFileSync(prefix + '.json', 'utf8'));
        assert.equal(saved.candidate.zip, release.manifest.zip);
        assert.equal(saved.poses, t.poses);
        continue;
      }
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      const proof = auditPage(page, url);
      try {
        await page.addInitScript(installDrawCounter, fallback);
        await page.addInitScript(installMeter);
        await page.addInitScript(
          (key) =>
            localStorage.setItem(
              key,
              JSON.stringify({
                language: 'en',
                muted: false,
                mix: { radio: 0, traffic: 0, guidance: 0 },
              }),
            ),
          SETTINGS_KEY,
        );
        const detach = await release.observe(page, url, false);
        await page.goto(url);
        await page.click('.title-track');
        await page.click('.ct-roster button:last-child');
        await page.locator('.ct-routes button').nth(1).click();
        await page.locator('.ct-selects select').first().selectOption(car);
        await page.click('.ct-go');
        await page.waitForSelector('.ct-sectors');
        await page.locator('.ct-ghost-source').filter({ hasText: 'Game AI ·' }).waitFor();
        await detach();
        await page.evaluate(listenToRates);
        await page.keyboard.press('Shift');
        await page.waitForFunction(() => window.releaseMeter?.context.state === 'running');
        const control = await page.evaluateHandle(listen, t);
        await page.waitForFunction(() => window.zipSession!.sim.getSnapshot().tick >= 360);
        await page.keyboard.press('p');
        await page.waitForSelector('.ct-stop');
        await page.waitForTimeout(740);
        await page.keyboard.press('p');
        await page.waitForFunction((n) => window.zipSession!.sim.getSnapshot().tick === n, t.ticks);
        const data = await control.evaluate((o) => o.result());
        const compressed = gzipSync(JSON.stringify(data.rows));
        writeFileSync(prefix + '.json.gz', compressed);
        const poses = Buffer.from(data.posesHash).toString('hex');
        assert.equal(poses, t.poses);
        assert.equal(
          await page.evaluate(() => (window.drawCount.webgpu ? 'webgpu' : 'webgl2')),
          backend,
        );
        const stats = summary(t, data);
        const report = {
          ...(await proof()),
          tools: release.tools,
          chrome: browser.version(),
          backend,
          car,
          ticks: t.ticks,
          coast: t.coast,
          brake: t.brake,
          rest: t.rest,
          input: t.input,
          poses,
          log: hash(compressed),
          stats,
        };
        assert(!Object.keys(report.candidate.files).some((key) => key.endsWith('.ogg')));
        writeFileSync(prefix + '.json', JSON.stringify(report, null, 2) + '\n');
        console.log(car, backend, stats.frames, stats.matched, stats.peak, stats.idle.high);
      } catch (e) {
        console.error(car, backend, (await page.innerText('body')).slice(-310));
        throw e;
      } finally {
        await page.close();
      }
    }
  }
});
