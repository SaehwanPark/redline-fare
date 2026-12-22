import { candidateRun } from '../art/served';
import { graphicsError } from './graphics-errors';
import { issued, useLicense } from './licensed';
import { useEnglish } from './language';
import { startShift } from './start-shift';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Browser } from 'playwright';
import { productionSite } from './production';
import { frameMs, saveKey, record, installClock } from './keyboard';
import { installDrawCounter, measureDraws } from './draw-calls';
import { CURB_STOP_TOTAL_SEC } from '../../src/dispatch/curb-stop';

const korean = process.argv.includes('--ko');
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
  const proof = candidateRun(page, url);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
  });
  try {
    await page.addInitScript(installClock, frameMs);
    await page.addInitScript(installDrawCounter, fallback);
    if (!korean) await useEnglish(page);
    await useLicense(page);
    await page.goto(url + '?track=' + scene);
    if (philly) await startShift(page);
    else await page.locator('.hud-call-card').waitFor({ state: 'attached' });
    const checkpoints = Object.entries(recording.milestones);
    const prefix =
      'artifacts/browser/' + scene + (korean ? '-ko-' : '-') + (fallback ? 'webgl2' : 'webgpu');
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
      const hint = page.locator('.hud-ride-hint');
      // Alignment now includes a variable approach. Release W and inspect
      // every displayed frame until the first opportunity to pull away.
      const waiting = korean ? /출발/ : /Pull away/;
      const limit = Math.ceil((CURB_STOP_TOTAL_SEC * 1000) / frameMs);
      let aligned = false;
      for (let i = 1; i <= limit; i++) {
        await page.waitForTimeout(45);
        await page.evaluate(() => window.replayKeys(['']));
        const prompt = await hint.innerText({ timeout: 2000 });
        if (waiting.test(prompt)) {
          assert.equal(await page.locator('.hud-speed').innerText(), '0');
          console.log('Ready to depart', pickup + i, 'released frames', i);
          aligned = true;
          break;
        }
        assert.match(prompt, korean ? /정차 중/ : /Pulling in/);
      }
      assert(aligned, 'Missed the pickup departure prompt');
      await page.screenshot({ path: prefix + '-waiting.png' });
      await page.waitForTimeout(45);
      await page.evaluate(() => window.replayKeys(['W']));
      assert(!(await hint.isVisible()));
      assert(
        await page.getByRole('region', { name: korean ? '하차 지점' : 'Dropoff' }).isVisible(),
      );
      assert.equal(
        await page.evaluate((k) => localStorage.getItem(k), saveKey),
        JSON.stringify(issued),
      );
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
          const expected = stage.endsWith('_aligning')
            ? korean
              ? '정차 중'
              : 'Pulling in'
            : '30 km/h';
          assert(prompt.includes(expected), stage + ' showed ' + prompt);
          if (stage === 'to_dropoff') {
            const ride = page.locator('.hud-ride-card');
            assert((await ride.innerText()).includes(recording.trips[0]!.offer.dropoffName));
            assert(await ride.getByRole('meter').isVisible());
            const name = korean
              ? '자동 확대·축소 미니맵 · D 하차 지점'
              : 'Auto-zoom minimap · D Dropoff';
            assert(await page.getByRole('img', { name, exact: true }).isVisible());
          }
          await page.screenshot({ path: prefix + '-' + stage + '.png' });
        }
      }
      const dialogue = await page
        .locator('.hud-settlement-card .hud-dialogue')
        .innerText({ timeout: 3000 });
      assert.equal(/[가-힣]/.test(dialogue), korean, dialogue);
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
      if (report.minimumFareTopUp)
        assert(items.includes((korean ? '최저 운임 +$' : 'Min fare +$') + report.minimumFareTopUp));
      const tripLabel = korean
        ? progression.completedCalls + '건'
        : progression.completedCalls === 1
          ? '1 trip'
          : progression.completedCalls + ' trips';
      assert.equal(
        await page.locator('.hud-wallet-bar').getByText(tripLabel, { exact: true }).count(),
        1,
      );
      const save = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key) ?? 'null'),
        saveKey,
      );
      assert.deepEqual(save, philly ? progression : issued);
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
    assert.equal(draws.length, recording.frames.length);
    assert(
      draws.every((n) => n > 0),
      'Missing draw samples',
    );
    assert.equal(overBudget, 0);
    assert.equal(backend, fallback ? 'webgl2' : 'webgpu');
    if (philly) {
      await page.reload();
      await page.waitForFunction(
        (label) => document.body.innerText.includes(label),
        korean ? '3건' : '3 trips',
        {
          polling: 50,
        },
      );
    }
    const candidate = await proof?.();
    assert.deepEqual(errors, []);
    writeFileSync(
      'artifacts/browser/' + scene + '-' + backend + '-draws.json',
      JSON.stringify({ ...result, draws, candidate }),
    );
  } finally {
    await page.close();
  }
}

mkdirSync('artifacts/browser', { recursive: true });
const server = await productionSite(4189);
try {
  const { url } = server;
  const browser = await chromium.launch({
    channel: 'chrome',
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
