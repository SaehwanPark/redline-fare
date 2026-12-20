import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Browser } from 'playwright';
import { preview } from 'vite';
import { frameMs, saveKey, record, installClock } from './keyboard';

async function replay(browser: Browser, url: string, philly: boolean) {
  const scene = philly ? 'philly' : 'mini_city';
  const recording = await record(philly);
  writeFileSync('artifacts/browser/' + scene + '-keyboard.json', JSON.stringify(recording));
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.addInitScript(installClock, frameMs);
    await page.goto(url + '?track=' + scene);
    await page.waitForFunction(() => document.body.innerText.includes('Accept (F)'), null, {
      polling: 50,
      timeout: 20000,
    });
    let start = 0;
    for (const { frame, report, progression } of recording.trips) {
      while (start < frame) {
        // Let the normal HUD throttle expire just before the last physics
        // frame. No extra simulation ticks are allowed between calls.
        const end = start === frame - 1 ? frame : Math.min(frame - 1, start + 20);
        if (end === frame)
          await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 45)));
        await page.evaluate(
          (entries) => window.replayKeys(entries),
          recording.frames.slice(start, end),
        );
        start = end;
      }
      const amount = await page
        .locator('.hud-settlement-card .hud-call-header strong')
        .textContent({ timeout: 3000 });
      assert.equal(amount, '+$' + report.totalPayout);
      const tripLabel =
        progression.completedCalls === 1 ? '1 trip' : progression.completedCalls + ' trips';
      assert.equal(
        await page.locator('.hud-wallet-bar').getByText(tripLabel, { exact: true }).count(),
        1,
      );
      const save = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key) ?? 'null'),
        saveKey,
      );
      assert.deepEqual(save, philly ? progression : null);
      console.log(scene, report.callId, frame, amount, progression.wallet);
    }
    if (philly) {
      await page.reload();
      await page.waitForFunction(() => document.body.innerText.includes('3 trips'), null, {
        polling: 50,
      });
    }
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

mkdirSync('artifacts/browser', { recursive: true });
const server = await preview({ preview: { port: 4189, host: '127.0.0.1' } });
try {
  const url = server.resolvedUrls?.local[0];
  assert(url);
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    await replay(browser, url, false);
    await replay(browser, url, true);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
