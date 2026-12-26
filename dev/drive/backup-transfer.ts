import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { preview } from 'vite';
import { chromeBuild } from '../browser/production';
import { installDrawCounter } from '../browser/draw-calls';
import { decodeBackup } from '../../src/shared/save-backup';
import { previousId, productId } from '../../src/shared/storage-keys';
import { SAVE_KEY } from '../../src/progression-store';
import { SETTINGS_KEY } from '../../src/settings-store';
import { trophyPrefix } from '../../src/trophy-store';

const dir = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/drive/61b';
mkdirSync(dir, { recursive: true });
const fixture = JSON.parse(
  gunzipSync(readFileSync('docs/data/drive/61a/saves.json.gz')).toString(),
)[2];
const old = fixture.storage as Record<string, string>;
const restoreKey = previousId + ':progression:v1';
const settings = previousId + ':settings:v1';
const progress = { ...JSON.parse(old[restoreKey]!), wallet: 117 };
const rows: object[] = [];
const root = process.env.DRIVE_PREVIOUS ?? 'artifacts/drive/61a';

async function older(path: string) {
  const outDir = resolve(root, path);
  assert(readFileSync(outDir + '/index.html').length > 0);
  return preview({
    configFile: false,
    root: outDir,
    publicDir: false,
    build: { outDir },
    preview: { host: '127.0.0.1', port: 0 },
    logLevel: 'error',
  });
}
const online = await older('live/root'),
  prior = await older('previous');
try {
  await chromeBuild(async (browser, url, gl) => {
    const engine = gl ? 'gl' : 'gpu';
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    page.setDefaultTimeout(12000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(installDrawCounter, gl);
    await page.addInitScript(
      (source) => {
        if (!localStorage.getItem(Object.keys(source)[0]!))
          for (const [key, value] of Object.entries(source)) localStorage.setItem(key, value);
      },
      { ...old, [settings]: JSON.stringify({ language: gl ? 'en' : 'ko', muted: true }) },
    );
    const source = page.locator('.backup-menu');
    try {
      await page.goto(url + '?seed=71');
      await page.locator('.title-trophies').waitFor();
      assert.match(await page.innerText('.title-trophies'), /3\s*\/90/);
      assert.equal(await page.evaluate((k) => localStorage.getItem(k), SAVE_KEY), old[restoreKey]);
      // Simulate progress saved after the rename. The original slot must not change.
      await page.evaluate(
        ({ key, progress }) => localStorage.setItem(key, JSON.stringify(progress)),
        { key: SAVE_KEY, progress },
      );
      await page.reload();
      await page.locator('.title-links button').nth(1).click();
      await source.waitFor();
      assert.equal(await page.inputValue('.backup-target select'), 'current');
      for (const [version, server] of [
        ['current', null],
        ['1.82', prior],
        ['1.67', online],
      ] as const) {
        await page.selectOption('.backup-target select', version);
        const file = page.waitForEvent('download');
        await source.locator('footer .hud-btn-primary').click();
        const downloaded = await file;
        const text = readFileSync(await downloaded.path(), 'utf8');
        const parsed = await decodeBackup(text);
        assert(parsed.ok);
        assert.deepEqual(parsed.progress, progress);
        assert.equal(parsed.trophies?.length ?? 0, version === '1.67' ? 0 : 3);
        const payload = JSON.parse(text);
        assert.equal(payload.format, server ? previousId : productId);
        assert.equal(payload.version, version === '1.67' ? 2 : 3);
        assert(downloaded.suggestedFilename().startsWith(productId + '-'));
        await source.locator('[role=status]').waitFor();
        for (const width of [800, 1440, 1920]) {
          const height = width === 800 ? 500 : width === 1440 ? 900 : 1080;
          await page.setViewportSize({ width, height });
          const name = 'export-' + engine + '-' + version + (width === 800 ? '' : '-' + width);
          await page.screenshot({ path: dir + '/' + name + '.jpg', quality: 90 });
          assert(
            await source.evaluate((e) => {
              const r = e.getBoundingClientRect();
              const select = e.querySelector('select')!;
              return (
                r.top >= 0 &&
                r.left >= 0 &&
                r.bottom <= innerHeight &&
                r.right <= innerWidth &&
                e.scrollHeight <= e.clientHeight &&
                e.scrollWidth <= e.clientWidth &&
                select.clientWidth >= 120
              );
            }),
            'Clipped export at ' + name,
          );
        }
        await page.setViewportSize({ width: 800, height: 500 });
        assert.equal(
          await page.evaluate((k) => localStorage.getItem(k), restoreKey),
          old[restoreKey],
        );
        if (!server) continue;
        // A fresh browser profile prevents a surviving local state from passing the test.
        const target = await browser.newPage({ viewport: { width: 800, height: 500 } });
        target.on('pageerror', (e) => errors.push(e.message));
        target.setDefaultTimeout(12000);
        await target.addInitScript(installDrawCounter, gl);
        await target.addInitScript(
          (k) => localStorage.setItem(k, JSON.stringify({ language: 'en', muted: true })),
          settings,
        );
        const name = version + '-' + engine;
        try {
          await target.goto(server.resolvedUrls!.local[0]! + '?seed=71');
          await target.getByRole('button', { name: 'Backups', exact: true }).click();
          assert.equal(await target.evaluate((k) => localStorage.getItem(k), restoreKey), null);
          await target.locator('.backup-menu input[type=file]').setInputFiles({
            name: downloaded.suggestedFilename(),
            mimeType: 'application/json',
            buffer: Buffer.from(text),
          });
          await target.getByRole('button', { name: 'Replace progress', exact: true }).click();
          await target.locator('.backup-menu [role=status]').waitFor();
          await target.screenshot({ path: dir + '/rollback-' + name + '.jpg', quality: 90 });
          await target.reload();
          await target.getByRole('button', { name: 'Backups', exact: true }).waitFor();
          const restored = await target.evaluate(
            ({ key, prefix }) => ({
              current: JSON.parse(localStorage.getItem(key) ?? 'null'),
              trophies: Object.keys(localStorage)
                .filter((k) => k.startsWith(prefix))
                .sort()
                .map((k) => localStorage.getItem(k)),
              gpu: window.drawCount.webgpu > 0,
              gl: window.drawCount.webgl2 > 0,
            }),
            { key: restoreKey, prefix: trophyPrefix.replace(productId, previousId) },
          );
          assert.deepEqual(restored.current, progress);
          assert.deepEqual(
            restored.trophies,
            version === '1.67'
              ? []
              : Object.keys(old)
                  .filter((k) => k.includes(':trophies:'))
                  .sort()
                  .map((k) => old[k]),
          );
          assert.equal(gl ? restored.gl : restored.gpu, true);
          rows.push({
            version,
            engine,
            bytes: Buffer.byteLength(text),
            sha256: payload.sha256,
            trophies: restored.trophies.length,
            wallet: restored.current.wallet,
            license: restored.current.license,
          });
          console.log(
            name,
            restored.current.license,
            restored.current.wallet,
            restored.trophies.length,
          );
        } catch (error) {
          await target.screenshot({ path: dir + '/target-failure.jpg' });
          throw error;
        } finally {
          await target.close();
        }
      }
      assert.deepEqual(errors, []);
      assert.equal(
        await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).muted, SETTINGS_KEY),
        true,
      );
    } catch (error) {
      await page.screenshot({ path: dir + '/export-failure.jpg' });
      throw error;
    } finally {
      await page.close();
    }
  });
  assert.equal(rows.length, 4);
  writeFileSync(dir + '/rollback.json', JSON.stringify(rows) + '\n');
} finally {
  await Promise.all([online.close(), prior.close()]);
}
