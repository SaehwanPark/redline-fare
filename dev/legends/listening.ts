import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { SETTINGS_KEY } from '../../src/settings-store';
import { legends } from '../../src/shared/circuit/legends';
import { soundSummary } from './listening-check';
import { installDrawCounter } from '../browser/draw-calls';
import { installMeter } from './native-observer';
import { withRelease, auditPage } from './release-site';
import { listeningTape } from './listening-tape';
import { listenToRates, listen } from './listening-observer';
import { hash } from './inputs';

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
        const stats = soundSummary(t, data);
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
