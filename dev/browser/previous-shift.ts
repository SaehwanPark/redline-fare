import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { BrowserContext } from 'playwright';
import { decodeBackup } from '../../src/shared/save-backup';
import { installDrawCounter } from './draw-calls';
import { useLicense } from './licensed';
import { installClock, frameMs, type record, saveKey } from './keyboard';
import { startShift } from './start-shift';

// Only supply a licensed driver for the first visit. The old production app
// settles a natural call. Later visits use the same origin and write nothing.
export async function settleOldShift(context: BrowserContext, url: string, fallback: boolean) {
  const page = await context.newPage();
  try {
    // This page is running the original city. A new recording advances past
    // its first stop with different keys because alignment now takes longer.
    const archive = readFileSync('docs/metrics/1.25.0-endurance.json.gz');
    assert.equal(
      createHash('sha256').update(archive).digest('hex'),
      'c398880bf8cc1a4031f2fd8c2e3b3970c9cf797b1b40a72cf41aabd63d5cfc5a',
    );
    const original: Awaited<ReturnType<typeof record>> = JSON.parse(
      gunzipSync(archive).toString('utf8'),
    ).cityInputs;
    assert.equal(original.seed, 20261219);
    assert.equal(original.frameMs, frameMs);
    const { trips, frames } = original;
    const [first] = trips;
    assert(first);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await useLicense(page);
    await page.addInitScript(installDrawCounter, fallback);
    await page.addInitScript(installClock, frameMs);
    await page.goto(url);
    await startShift(page);
    for (let i = 0; i < first.frame - 1; i += 20)
      await page.evaluate(
        (batch) => window.replayKeys(batch),
        frames.slice(i, Math.min(i + 20, first.frame - 1)),
      );
    // The old HUD uses a wall-clock throttle. Wait before the settlement
    // input, without adding ticks after the original final command.
    await page.waitForTimeout(80);
    await page.evaluate(
      (keys) => window.replayKeys(keys),
      frames.slice(first.frame - 1, first.frame),
    );
    const saved = await page.evaluate((k) => localStorage.getItem(k), saveKey);
    assert(saved);
    assert.deepEqual(JSON.parse(saved), first.progression);
    await page.locator('.hud-settlement-card').waitFor({ state: 'attached' });
    assert.deepEqual(errors, []);
    return saved;
  } finally {
    await page.close();
  }
}

export async function exportShift(
  context: BrowserContext,
  url: string,
  saved: string,
  fallback: boolean,
) {
  const page = await context.newPage();
  try {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.addInitScript(installDrawCounter, fallback);
    await page.goto(url);
    await page.getByRole('button', { name: '백업', exact: true }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: '백업 다운로드', exact: true }).click(),
    ]);
    const data = readFileSync(await download.path(), 'utf8');
    assert.deepEqual(await decodeBackup(data), {
      ok: true,
      progress: JSON.parse(saved),
      legacy: false,
    });
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), saveKey), saved);
    assert.deepEqual(errors, []);
    return JSON.parse(data);
  } finally {
    await page.close();
  }
}
