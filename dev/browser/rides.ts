import { startShift } from './start-shift';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Browser } from 'playwright';
import { preview } from 'vite';
import { frameMs, saveKey, record, installClock } from './keyboard';
import { installDrawCounter, measureDraws } from './draw-calls';

const fallback = process.argv.includes('--webgl2');

async function replay(browser: Browser, url: string, philly: boolean) {
  const scene = philly ? 'philly' : 'mini_city';
  const recording = await record(philly);
  writeFileSync('artifacts/browser/' + scene + '-keyboard.json', JSON.stringify(recording));
  // Philly's first drop-off turns toward the waterfront. At 21:9 the same
  // camera can see many more landmark, surface and wall segments at once.
  const viewport = { width: philly ? 1260 : 960, height: 540 };
  const page = await browser.newPage({ viewport });
  const draws: number[] = [];
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.addInitScript(installClock, frameMs);
    await page.addInitScript(installDrawCounter, fallback);
    await page.goto(url + '?track=' + scene);
    if (philly) await startShift(page);
    else await page.locator('.hud-call-card').waitFor({ state: 'attached' });
    const checkpoints = Object.entries(recording.milestones);
    const prefix = 'artifacts/browser/' + scene + '-' + (fallback ? 'webgl2' : 'webgpu');
    if (philly) {
      assert.deepEqual(
        checkpoints.map(([name]) => name),
        ['to_pickup', 'pickup_stop_aligning', 'to_dropoff', 'dropoff_stop_aligning'],
      );
      // The reference driver holds W through both stops. Release it on a
      // separate approach to observe the wait prompt without altering the
      // six-tick keyboard recording used by settlement and endurance tests.
      const pickup = recording.milestones.pickup_stop_aligning!;
      for (let i = 0; i < pickup; i += 20) {
        await page.evaluate(
          (keys) => window.replayKeys(keys),
          recording.frames.slice(i, Math.min(pickup, i + 20)),
        );
      }
      await page.evaluate(() => window.replayKeys(Array<string>(12).fill('')));
      await page.waitForTimeout(45);
      await page.evaluate(() => window.replayKeys(['']));
      const hint = page.locator('.hud-ride-hint');
      assert.match(await hint.innerText({ timeout: 2000 }), /Pull away/);
      await page.screenshot({ path: prefix + '-waiting.png' });
      await page.waitForTimeout(45);
      await page.evaluate(() => window.replayKeys(['W']));
      assert(!(await hint.isVisible()));
      assert(await page.getByRole('region', { name: 'Dropoff' }).isVisible());
      assert.equal(await page.evaluate((k) => localStorage.getItem(k), saveKey), null);
      await page.reload();
      await startShift(page);
    }
    let start = 0;
    for (const { frame, report, progression } of recording.trips) {
      while (start < frame) {
        // Let the normal HUD throttle expire just before the last physics
        // frame. No extra simulation ticks are allowed between calls.
        const limit = checkpoints[0]?.[1] ?? frame;
        const end = start === limit - 1 ? limit : Math.min(limit - 1, start + 20);
        if (end === limit)
          await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 45)));
        draws.push(...(await page.evaluate(measureDraws, recording.frames.slice(start, end))));
        start = end;
        if (checkpoints[0]?.[1] === end) {
          const [stage] = checkpoints.shift()!;
          const prompt = await page.locator('.hud-ride-hint').innerText({ timeout: 2000 });
          const expected = stage.endsWith('_aligning') ? 'Pulling in' : '30 km/h';
          assert(prompt.includes(expected), stage + ' showed ' + prompt);
          if (stage === 'to_dropoff') {
            const ride = page.locator('.hud-ride-card');
            assert((await ride.innerText()).includes(recording.trips[0]!.offer.dropoffName));
            assert(await ride.getByRole('meter').isVisible());
          }
          await page.screenshot({ path: prefix + '-' + stage + '.png' });
        }
      }
      const amount = await page
        .locator('.hud-settlement-card .hud-call-header strong')
        .textContent({ timeout: 3000 });
      assert.equal(amount, '+$' + report.totalPayout);
      if (progression.completedCalls === 1)
        await page.screenshot({ path: prefix + '-settled.png' });
      const items = await page.locator('.hud-settlement-breakdown span').allTextContents();
      const total = items.reduce((sum, item) => {
        const match = /([+-]?)\$(\d+)$/.exec(item);
        assert(match, 'Unrecognized fare line: ' + item);
        return sum + (match[1] === '-' ? -1 : 1) * Number(match[2]);
      }, 0);
      assert.equal(total, report.totalPayout, items.join(', '));
      if (report.minimumFareTopUp) assert(items.includes('Min fare +$' + report.minimumFareTopUp));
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
    const counter = await page.evaluate(() => window.drawCount);
    const backend = counter.webgpu > 0 ? 'webgpu' : 'webgl2';
    const peak = draws.reduce((a, b) => Math.max(a, b));
    const overBudget = draws.filter((n) => n > 100).length;
    const result = {
      scene,
      backend,
      viewport,
      peak,
      overBudget,
      firstPeakFrame: draws.indexOf(peak) + 1,
    };
    console.log(result);
    writeFileSync(
      'artifacts/browser/' + scene + '-' + backend + '-draws.json',
      JSON.stringify({ ...result, draws }),
    );
    assert.equal(draws.length, recording.frames.length);
    assert(
      draws.every((n) => n > 0),
      'Missing draw samples',
    );
    assert.equal(overBudget, 0);
    if (fallback) assert.equal(backend, 'webgl2');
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
const server = await preview({
  build: { outDir: process.env.PHILLY_BUILD_DIR ?? 'dist' },
  preview: { port: 4189, host: '127.0.0.1' },
});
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
