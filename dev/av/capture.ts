import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { uncachedNavigations } from '../art/served';
import { verifiedSite, viewport, hash } from '../mountain/site';
import { clips, enter, frames, reference } from './scenes';
import { blankPlates, hideLabels } from './blind/veil';
import { prepare } from './probe';

const root = resolve(process.env.DRIVE_VIEWS_DIR ?? 'artifacts/av/63a');
const anonymous = process.argv.includes('--anonymous');
const args = process.argv.slice(2).filter((a) => a !== '--anonymous');
const targets = clips.filter((c) => !args.length || args.includes(c.id));
assert(targets.length);
const { manifest, serve } = verifiedSite();
assert.equal(manifest.zip, reference.zip);
const server = await serve();
const browser = await chromium.launch({ channel: 'chrome' });
const quick = process.env.AV_STILLS === '1';
try {
  for (const c of targets) {
    const dir = join(root, c.id);
    mkdirSync(dir, { recursive: true });
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    const errors: string[] = [];
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    const proof = await uncachedNavigations(page, server.url);
    assert(proof);
    try {
      console.log('enter', c.id);
      if (anonymous) await blankPlates(page);
      const input = await enter(page, server.url, c, false);
      const plates = anonymous ? await hideLabels(page) : 0;
      await page.evaluate(
        '{const __name=f=>f;(' + prepare + ')(' + JSON.stringify(input) + ');void 0}',
      );
      for (let i = 0; i < c.start / 6; i += 25) {
        await page.evaluate((n) => window.avTake.advance(n, false), Math.min(25, c.start / 6 - i));
      }
      console.log('ready', c.id);
      for (let i = 0; i < frames; i++) {
        await page.evaluate(() => window.avTake.advance(1, true));
        if (!quick || i === 0 || i === 119 || i === 239) {
          await page.screenshot({ path: join(dir, i + '.jpg'), quality: 95 });
        }
      }
      const { rows, events, camera, ...view } = await page.evaluate(() => window.avTake.end());
      console.log(c.id, view, events.filter(([t]) => t > c.start).slice(0, 26));
      assert.equal(view.view, 'chase');
      assert.equal(view.light, c.light);
      assert.equal(view.backend, 'WebGPU');
      const { info, stats } = await page.evaluate(() => window.duelAudio.finish());
      assert(stats.every((s) => s.peak > 0 && s.peak <= 1));
      const audio = Buffer.from(
        await page.evaluate(({ from, count }) => window.duelAudio.pcm(from, from + count), {
          from: c.start / 2,
          count: frames,
        }),
        'base64',
      );
      assert.equal(audio.length, frames * 800 * 4);
      const receipt = await proof();
      assert.equal(receipt.zip, manifest.zip);
      assert.deepEqual(errors, []);
      const report = {
        ...c,
        ...view,
        ...(anonymous ? { plates } : {}),
        seed: input.seed,
        input: input.digest,
        viewport,
        frames,
        chrome: browser.version(),
        events,
        camera,
        archive: receipt.zip,
        files: Object.keys(receipt.files).sort(),
        audio: hash(audio),
        info,
        stats: stats.map((s) => s.levels.slice(c.start / 2)),
        rows,
      };
      writeFileSync(join(dir, 'report.json.gz'), gzipSync(JSON.stringify(report)));
      writeFileSync(join(dir, 'sound.pcm'), audio);
      console.log(c.id, rows.length, hash(JSON.stringify(rows)), report.audio);
    } catch (error) {
      await page.screenshot({ path: join(dir, 'error.jpg') }).catch(() => {});
      console.error(
        await page.evaluate(() => ({
          title: document.body.innerText.slice(0, 220),
          audio: window.duelAudio?.info.contexts,
          tick: window.zipSession?.sim.getSnapshot().tick,
        })),
      );
      throw error;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
