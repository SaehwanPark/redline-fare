import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { BrowserContext } from 'playwright';
import { decodeBackup } from '../../src/shared/save-backup';
import { installDrawCounter } from './draw-calls';
import { useLicense } from './licensed';
import { installClock, frameMs, record, saveKey } from './keyboard';
import { startShift } from './start-shift';

// Only supply a licensed driver for the first visit. The old production app
// settles a natural call. Later visits use the same origin and write nothing.
export async function settleOldShift(context: BrowserContext, url: string, fallback: boolean) {
  const page = await context.newPage();
  try {
    const { trips, frames } = await record(true);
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
