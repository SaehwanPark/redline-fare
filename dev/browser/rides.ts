import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Browser } from 'playwright';
import { preview } from 'vite';
import { CitySimulation } from '../../src/core';
import { PHILLY_GRAPH, PHILLY_CITY_PACK, PHILLY_WORLD_LAYOUT } from '../../src/data/philly-city';
import { MINI_CITY_GRAPH, MINI_CITY_WORLD_LAYOUT } from '../../src/data/mini-city';
import { drive } from '../headless/route-driver';
import { makeInput, detectSnapshotAnomalies } from '../headless/scenarios';

const seed = 20261219;
const frameMs = 50;
const ticksPerFrame = 6;
const saveKey = 'philly-fare:progression:v1';

// Record only keys from the actual spawn and default offer, including the trip
// between each drop-off and the next pickup. No test poses or preset calls.
async function record(philly: boolean) {
  const city = await CitySimulation.create({
    layout: philly ? PHILLY_WORLD_LAYOUT : MINI_CITY_WORLD_LAYOUT,
    roadGraph: philly ? PHILLY_GRAPH : MINI_CITY_GRAPH,
    ...(philly ? { cityPack: PHILLY_CITY_PACK } : {}),
    seed,
    presetId: philly ? 'ff_compact' : 'fr_coupe',
    autoCycleTime: philly,
    autoTroubles: philly,
    timeOfDay: 'midday',
    drivingMode: 'Comfort',
    freeVehicleMode: !philly,
  });
  const frames: string[] = [];
  const trips = [];
  try {
    const v = city.getVehicleSnapshot();
    for (let n = 0; n < 3; n++) {
      const offer = city.spawnCall(
        n === 0 ? { tier: 'standard_vip', autoAccept: false } : { autoAccept: true },
      );
      assert(offer && (n > 0 || city.acceptOffer()));
      const start = frames.length;
      while (city.dispatch.getPhase() !== 'settled') {
        assert(frames.length - start < 12000, 'keyboard trip exceeded ten simulated minutes');
        const command = drive(city);
        // Digital steering returns more slowly than analog. Release the key as
        // the front wheels reach the requested angle.
        const error = command.steer - (0.65 * v.wheels[0].steerAngleRad) / 0.46;
        const steer = Math.abs(error) > 0.075 ? Math.sign(error) : 0;
        const input = makeInput(
          Number(command.throttle > 0.1),
          Number(command.brake > 0.05),
          steer,
        );
        frames.push(
          (input.throttle ? 'W' : input.brake ? 'S' : '') +
            (steer > 0 ? 'A' : steer < 0 ? 'D' : '') +
            (frames.length === start ? 'F' : ''),
        );
        for (let k = 0; k < ticksPerFrame; k++) {
          city.step(input);
          assert.equal(detectSnapshotAnomalies(v).length, 0);
        }
      }
      const report = city.dispatch.getSnapshot().lastSettlement;
      assert(report && report.callId === offer.callId);
      assert.equal(city.sim.getPoseRevision(), 0);
      assert.equal(city.getProgression().completedCalls, n + 1);
      trips.push({ frame: frames.length, offer, report, progression: city.getProgression() });
    }
    return { seed, frameMs, frames, trips };
  } finally {
    city.dispose();
  }
}

declare global {
  interface Window {
    replayKeys: (entries: string[]) => void;
  }
}

// Control only the presentation clock and keyboard. The production game has
// no automation hooks and shares no mutable state with the reference run.
function installClock(frameMs: number) {
  const queued = new Map<number, FrameRequestCallback>();
  let id = 0,
    time = 100000,
    keys = '';
  window.requestAnimationFrame = (callback) => {
    queued.set(++id, callback);
    return id;
  };
  window.cancelAnimationFrame = (n) => {
    queued.delete(n);
  };
  window.replayKeys = (entries) => {
    for (const frame of entries) {
      for (const key of keys)
        if (!frame.includes(key))
          window.dispatchEvent(
            new KeyboardEvent('keyup', {
              code: 'Key' + key,
              key: key.toLowerCase(),
              bubbles: true,
            }),
          );
      for (const key of frame)
        if (!keys.includes(key))
          window.dispatchEvent(
            new KeyboardEvent('keydown', {
              code: 'Key' + key,
              key: key.toLowerCase(),
              bubbles: true,
            }),
          );
      keys = frame;
      const callbacks = [...queued.values()];
      queued.clear();
      time += frameMs;
      for (const cb of callbacks) cb(time);
    }
  };
}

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
      assert(
        (await page.locator('.hud-wallet-bar').innerText()).includes(
          progression.completedCalls + ' trips',
        ),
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
