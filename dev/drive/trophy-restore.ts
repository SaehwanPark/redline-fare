import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { Page } from 'playwright';
import { lab } from './lab';
import { trophyProbe } from './trophy-probe';
import { trophyPrefix } from '../../src/trophy-store';
import { trophy, type Trophy } from '../../src/shared/trophies';
import { encodeBackup, decodeBackup } from '../../src/shared/save-backup';
import { SAVE_KEY } from '../../src/progression-store';
import { createInitialProgression } from '../../src/shared/progression';

const dir = 'artifacts/drive/58b';
mkdirSync(dir, { recursive: true });
const path = process.argv[2] ?? dir + '/earn-gpu.json.gz';
const samples: Trophy[] = JSON.parse(gunzipSync(readFileSync(path)).toString()).saved.items;
assert.equal(samples.length, 90);
const original = samples[0]!;
const progress = createInitialProgression();
const backup = await encodeBackup(progress, samples);
const previous = JSON.stringify({
  format: 'redline-fare',
  version: 2,
  progress,
  sha256: createHash('sha256').update(JSON.stringify(progress)).digest('hex'),
});
const site = await lab([trophyProbe]);
const rows = [];

async function inspect(page: Page, content: string) {
  await page.locator('.backup-menu input[type=file]').setInputFiles({
    name: 'local.json',
    mimeType: 'application/json',
    buffer: Buffer.from(content),
  });
  await page.locator('.backup-summary').nth(1).waitFor();
}
async function confirm(page: Page) {
  await page.locator('.backup-menu footer .hud-btn-primary').click();
  await page.locator('.backup-menu [role=status]').waitFor();
}
async function read(page: Page) {
  return page.evaluate(() => window.awards.read());
}

try {
  for (const gl of [false, true]) {
    const page = await site.open(gl, gl);
    const next = page.waitForEvent('popup');
    await page.evaluate(() => {
      window.open(location.href, '_blank');
    });
    const peer = await next;
    await peer.locator('.title-pass').waitFor();
    const submit = (tab: Page, result: Trophy) =>
      tab.evaluate((item) => window.awards.save(item), result);
    // Race two identical submissions, then two different results for the same car.
    const responses = await Promise.all([submit(page, original), submit(peer, original)]);
    assert.deepEqual(responses.sort(), ['duplicate', 'first']);
    const fast = trophy(original, [
      ['a'.repeat(32), original.firstAt + 10, original.firstSeconds - 5],
    ]);
    const slow = trophy(original, [
      ['b'.repeat(32), original.firstAt + 20, original.firstSeconds + 10],
    ]);
    const repeats = await Promise.all([submit(peer, fast), submit(page, slow)]);
    assert.deepEqual(repeats, ['repeat', 'repeat']);
    const combined = trophy(original, [...original.finishes, ...fast.finishes, ...slow.finishes]);
    assert.deepEqual((await read(peer)).items, [combined]);
    assert.deepEqual((await read(page)).items, [combined]);
    await peer.close();
    await page.getByRole('button', { name: gl ? 'Backups' : '백업', exact: true }).click();
    await inspect(page, backup);
    const modal = page.locator('.backup-menu');
    const restore = modal.locator('footer .hud-btn-primary');
    const expected = [combined, ...samples.slice(1)];
    const prevCity = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
    await page.evaluate((prefix) => {
      const write = Storage.prototype.setItem;
      let left = 16;
      Storage.prototype.setItem = function (k, v) {
        if (k.startsWith(prefix) && left-- <= 0)
          throw new DOMException('Full', 'QuotaExceededError');
        write.call(this, k, v);
      };
      window.addEventListener(
        'allow-writes',
        () => {
          Storage.prototype.setItem = write;
        },
        { once: true },
      );
    }, trophyPrefix);
    await restore.click();
    await modal.locator('[role=alert]').waitFor();
    const partial = (await read(page)).items.length;
    assert.equal(partial, 17);
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY), prevCity);
    await page.evaluate(() => window.dispatchEvent(new Event('allow-writes')));
    await confirm(page);
    assert.deepEqual((await read(page)).items, expected);
    await inspect(page, previous);
    await confirm(page);
    assert.deepEqual((await read(page)).items, expected);
    const download = page.waitForEvent('download');
    await restore.click();
    const text = readFileSync(await (await download).path(), 'utf8');
    const decoded = await decodeBackup(text);
    assert(decoded.ok);
    assert.deepEqual(decoded.trophies, expected);
    await page.evaluate((k) => localStorage.setItem(k, '{'), trophyPrefix + 'up:evo');
    assert.equal((await read(page)).items.length, 89);
    await page.reload();
    await page.getByRole('button', { name: gl ? 'Backups' : '백업', exact: true }).click();
    await modal.locator('[role=alert]').waitFor();
    await inspect(page, text);
    const boxes = [];
    for (const width of [800, 1440, 1920]) {
      const height = width === 800 ? 500 : width === 1440 ? 900 : 1080;
      await page.setViewportSize({ width, height });
      const extent = await modal.evaluate((e) => ({
        width: e.clientWidth,
        height: e.clientHeight,
        scrollWidth: e.scrollWidth,
        scrollHeight: e.scrollHeight,
        lines: Array.from(e.querySelectorAll('article')).map((el) => el.innerText),
        footer: e.querySelector('footer')!.getBoundingClientRect().bottom,
      }));
      assert(extent.scrollWidth <= extent.width && extent.footer <= height, JSON.stringify(extent));
      assert(extent.lines[0]?.includes('89/90') && extent.lines[1]?.includes('90/90'));
      boxes.push({ width, height, extent });
      await page.screenshot({
        path: dir + '/backup-' + (gl ? 'gl' : 'gpu') + '-' + width + '.jpg',
        quality: 91,
      });
    }
    await confirm(page);
    const saved = await read(page);
    assert.equal(saved.damaged, 0);
    assert.deepEqual(saved.items, expected);
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), trophyPrefix + 'up:evo'), '{');
    await page.reload();
    await page.locator('.title-pass').waitFor();
    assert.deepEqual(await read(page), saved);
    const summary = {
      gl,
      responses,
      repeats,
      partial,
      bytes: Buffer.byteLength(text),
      first: combined.firstSeconds,
      best: combined.bestSeconds,
      count: combined.count,
      slots: saved.items.length,
    };
    rows.push({ ...summary, boxes });
    console.log(summary);
    await page.close();
  }
  writeFileSync(dir + '/restore.json.gz', gzipSync(JSON.stringify(rows)));
} finally {
  await site.close();
}
