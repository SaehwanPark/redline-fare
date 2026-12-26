import { uncachedNavigations } from '../art/served';
import { graphicsError } from './graphics-errors';
import { useEnglish } from './language';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { SAVE_KEY, PREVIOUS_SAVE_KEY } from '../../src/progression-store';
import { SETTINGS_KEY } from '../../src/settings-store';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';
import { createHash } from 'node:crypto';
import { createInitialProgression, type ProgressionState } from '../../src/shared/progression';
import { MAX_BACKUP_BYTES, decodeBackup, encodeBackup } from '../../src/shared/save-backup';
import { installDrawCounter } from './draw-calls';
import { chromeBuild } from './production';

const dir = process.env.DRIVE_BACKUPS_DIR ?? 'artifacts/browser/backups';
mkdirSync(dir, { recursive: true });
const after = readFileSync('artifacts/progression.json', 'utf8');
const before = readFileSync('artifacts/before-rr.json', 'utf8');
const progress: ProgressionState = JSON.parse(after);
const settings = JSON.stringify({ ...DEFAULT_SETTINGS, language: 'en', muted: true, keyboard: 70 });
assert.equal(progress.activeVehicleId, 'rr_classic');
assert.equal(progress.upgradesByVehicle.ff_compact.turbo, 1);

await chromeBuild(async (browser, url, fallback) => {
  const context = await browser.newContext({
    viewport: { width: 960, height: 540 },
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const backend = fallback ? 'webgl2' : 'webgpu';
  const prefix = dir + '/' + backend;
  const proof = await uncachedNavigations(page, url);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' || graphicsError.test(msg.text())) errors.push(msg.text());
  });
  page.setDefaultTimeout(12_000);
  await page.addInitScript(installDrawCounter, fallback);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const read = (key = SAVE_KEY) => page.evaluate((k) => localStorage.getItem(k), key);
  const reload = async () => {
    // Finish verifying this navigation's favicon and fonts before CDP
    // discards their response ids in the next navigation.
    if (proof) await page.waitForLoadState('networkidle');
    await page.reload();
  };
  const load = async (value: string) => {
    await page.evaluate(([key, value]) => localStorage.setItem(key!, value!), [SAVE_KEY, value]);
    await reload();
    await button('Backups').waitFor();
  };
  const preview = button('Replace progress');
  const status = page.locator('.backup-menu [role="status"]');
  const alert = page.locator('.backup-menu [role="alert"]');
  const open = async () => {
    await button('Backups').click();
    await button('Choose file').waitFor();
  };
  const choose = async (text: string) => {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      button('Choose file').click(),
    ]);
    await chooser.setFiles({
      name: 'driver.json',
      mimeType: 'application/json',
      buffer: Buffer.from(text),
    });
  };
  const download = async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      button('Download backup').click(),
    ]);
    assert.match(download.suggestedFilename(), /^drive-lets-drive-.*\.json$/);
    const text = readFileSync(await download.path(), 'utf8');
    const parsed = await decodeBackup(text);
    assert.deepEqual(parsed, { ok: true, progress, legacy: false });
    return text;
  };
  const fits = async () =>
    assert(
      await page
        .locator('.backup-menu')
        .evaluate((n) => n.scrollHeight <= n.clientHeight && n.scrollWidth <= n.clientWidth),
      'Clipped backup menu',
    );
  const replace = async () => {
    await preview.click();
    await status.filter({ hasText: 'Progress restored' }).waitFor();
    await fits();
    assert.equal(await read(SETTINGS_KEY), settings);
  };
  try {
    await useEnglish(page);
    await page.goto(url);
    await page.evaluate(({ key, value }) => localStorage.setItem(key, value), {
      key: SETTINGS_KEY,
      value: settings,
    });
    await load(after);
    await open();
    await fits();
    const data = await download();
    assert.equal(await read(), after);
    const changed = JSON.parse(data);
    changed.progress.wallet += 1;
    const invalid = [
      ['{', "valid Drive, Let's Drive!"],
      [JSON.stringify(changed), 'changed since'],
      [JSON.stringify({ ...changed, version: 99 }), 'different version'],
      [
        JSON.stringify({
          ...progress,
          ownedVehicleIds: [...progress.ownedVehicleIds, 'rr_classic'],
        }),
        "valid Drive, Let's Drive!",
      ],
      [' '.repeat(MAX_BACKUP_BYTES + 1), 'too large'],
    ] as const;
    for (const [text, reason] of invalid) {
      await choose(text);
      await alert.filter({ hasText: reason }).waitFor();
      assert.equal(await preview.count(), 0);
      assert.equal(await read(), after);
      assert.equal(await read(PREVIOUS_SAVE_KEY), null);
      await fits();
    }
    assert.equal(await download(), data);
    await choose(before);
    await preview.waitFor();
    await alert.filter({ hasText: 'without a checksum' }).waitFor();
    await fits();
    await button('Cancel').click();
    assert.equal(await read(), after);
    await choose(before);
    await replace();
    assert.deepEqual(JSON.parse((await read())!), JSON.parse(before));
    assert.equal(await read(PREVIOUS_SAVE_KEY), after);
    await page.keyboard.press('Escape');
    await page.locator('.title-city').click();
    await page.locator('.title-car').filter({ hasText: 'Civic' }).waitFor();
    await page.keyboard.press('f');
    await page.getByText(/Pick up ·/).waitFor();
    await page.keyboard.press('p');
    await open();
    await choose(data);
    await preview.waitFor();
    assert.equal(await page.locator('.backup-summary').count(), 2);
    await fits();
    await page.screenshot({ path: prefix + '-compare.png' });
    await replace();
    assert.deepEqual(JSON.parse((await read())!), progress);
    assert.deepEqual(JSON.parse((await read(PREVIOUS_SAVE_KEY))!), JSON.parse(before));
    await page.screenshot({ path: prefix + '-restored.png' });
    await button('Close backups').click();
    await page.locator('.pause-menu').filter({ hasText: '911 Heritage' }).waitFor();
    await button('Resume').click();
    await button('Accept (F)').waitFor();
    await reload();
    await page.locator('.title-city').click();
    await page.locator('.title-car').filter({ hasText: '911 Heritage' }).waitFor();
    await open();
    assert.equal(await download(), data);
    await button('Review previous').click();
    await replace();
    assert.deepEqual(JSON.parse((await read())!), JSON.parse(before));
    await button('Review previous').click();
    await replace();
    const saved = await read();
    const previous = await read(PREVIOUS_SAVE_KEY);
    assert.deepEqual(JSON.parse(saved!), progress);
    assert.deepEqual(JSON.parse(previous!), JSON.parse(before));

    // Exercise the second write of the two-key update, after the rollback copy.
    await page.evaluate((key) => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === key) throw new DOMException('Out of space', 'QuotaExceededError');
        write.call(this, k, v);
      };
    }, SAVE_KEY);
    await button('Review previous').click();
    await preview.click();
    await alert.filter({ hasText: 'Local saving failed' }).waitFor();
    assert.equal(await read(), saved);
    assert.equal(await read(PREVIOUS_SAVE_KEY), previous);
    assert.equal(await download(), data);
    await reload();
    await open();
    await choose(before);
    await preview.waitFor();
    const peer = await context.newPage();
    await peer.goto(new URL('./favicon.svg', url).href);
    await peer.evaluate(({ key, value }) => localStorage.setItem(key, value), {
      key: SAVE_KEY,
      value: before,
    });
    await peer.close();
    await alert.filter({ hasText: 'Another tab' }).waitFor();
    assert(await preview.isDisabled());
    await button('Cancel').click();
    assert(await button('Choose file').isDisabled());
    assert.equal(await download(), data);
    assert.equal(await read(), before);
    await load('{corrupt');
    await page.locator('.title-warning').filter({ hasText: 'unreadable' }).waitFor();
    await open();
    await alert.filter({ hasText: 'unreadable' }).waitFor();
    await choose(data);
    await replace();
    assert.equal(await read(SAVE_KEY + ':recovery'), '{corrupt');
    assert.deepEqual(JSON.parse((await read())!), progress);
    await button('Close backups').click();
    assert.equal(await page.locator('.title-warning').count(), 0);
    // Importing a learner during a shift must close dispatch and the pause menu.
    await page.keyboard.press('f');
    await page.getByText(/Pick up ·/).waitFor();
    await page.keyboard.press('p');
    await open();
    const learner = createInitialProgression();
    await choose(await encodeBackup(learner));
    await replace();
    await button('Close backups').click();
    await page.locator('[data-license=learner]').waitFor();
    assert.equal(await page.locator('.hud-call-card, .hud-ride-card, .pause-menu').count(), 0);
    assert.deepEqual(JSON.parse((await read(PREVIOUS_SAVE_KEY))!), progress);
    await open();
    await choose(await encodeBackup({ ...learner, license: 'skills' }));
    await replace();
    await button('Close backups').click();
    await reload();
    await page.locator('[data-license=skills]').waitFor();
    const { schema, license, ...v1 } = progress;
    assert.equal(schema, 2);
    assert.equal(license, 'issued');
    const sha256 = createHash('sha256').update(JSON.stringify(v1)).digest('hex');
    await open();
    await choose(JSON.stringify({ format: 'philly-fare', version: 1, progress: v1, sha256 }));
    await replace();
    assert.deepEqual(JSON.parse((await read())!), progress);
    assert.equal(JSON.parse((await read(PREVIOUS_SAVE_KEY))!).license, 'skills');
    await button('Close backups').click();
    await page.locator('[data-license=issued]').waitFor();
    await page.locator('.title-city').press('Enter');
    await page.locator('.title-drive').press('Enter');
    await button('Accept (F)').waitFor();
    const draws = await page.evaluate(() => window.drawCount);
    assert(draws[backend] > 0);
    assert.deepEqual(errors, []);
    const result = {
      candidate: await proof?.(),
      chrome: browser.version(),
      backend,
      downloadBytes: Buffer.byteLength(data),
      invalidRejected: invalid.length,
      garage: progress.ownedVehicleIds,
      wallet: progress.wallet,
      completed: progress.completedCalls,
      totalStars: progress.totalStars,
      restore: 'confirmed, cancel, undo, reload, learner, skills, v1 issued',
      protected: ['quota', 'other tab', 'corrupt local save', 'device settings'],
      errors,
    };
    writeFileSync(prefix + '.json', JSON.stringify(result, null, 2) + '\n');
    console.log(result);
  } finally {
    await context.close();
  }
});
