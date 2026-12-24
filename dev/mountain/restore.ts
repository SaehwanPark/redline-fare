import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright';
import { priorLap } from '../duel/prior-lap';
import { CircuitDriver } from '../../src/core/competition/driver';
import { mountainSimulation } from '../../src/mountain-simulation';
import { mountainKey } from '../../src/shared/mountain';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';
import { parseTrack } from '../../src/shared/circuit/track';
import { LapClock, formatTime } from '../../src/shared/circuit/timing';
import { GhostRecorder, encodeGhost } from '../../src/shared/circuit/ghost';
import { storedLap } from '../../src/circuit-store';
import { build, folder, hash } from './site';

// Reproduce the 42B Civic run with its 120 Hz controller. Seed only the
// IndexedDB backup so the game's recovery must rebuild the local best.
async function civic() {
  const track = parseTrack(
    JSON.parse(readFileSync(join(build, 'circuits/haruna.json'), 'utf8')),
    'haruna',
  );
  const key = mountainKey(track, 'ff_compact', DEFAULT_SETTINGS);
  const sim = await mountainSimulation(track, 10, 'ff_compact', 71);
  try {
    const clock = new LapClock(track, 10),
      record = new GhostRecorder(),
      driver = new CircuitDriver(track, 41001);
    const state = sim.getSnapshot(),
      cars = [{ state, spec: sim.getPreset(), loc: clock.loc }];
    for (let i = 0; i < 120000; i++) {
      sim.step(driver.drive(cars, 0));
      clock.tick(state);
      const lap = record.tick(state, clock);
      if (!lap) continue;
      assert(clock.best && clock.valid === 1 && !clock.fault && !state.totalCollisions);
      assert.equal(formatTime(lap.time), '8:16.205');
      const bytes = Buffer.from(encodeGhost(lap, key));
      return {
        key,
        best: storedLap(key, clock.best),
        ghost: bytes.toString('base64'),
        sha: hash(bytes),
        samples: hash(Buffer.from(lap.samples.buffer)),
      };
    }
    throw Error('Missing Civic ghost');
  } finally {
    sim.dispose();
  }
}
export async function restore(page: Page) {
  const gp = await priorLap();
  const before = await gp(page, true);
  const fixture = await civic();
  await page.evaluate(async ({ key, best, ghost }) => {
    if (localStorage.getItem(key)) throw Error('Expected an empty mountain store');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('redline-fare-replays', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('laps', 'readwrite');
        tx.objectStore('laps').add(
          { record: best, ghost: Uint8Array.from(atob(ghost), (c) => c.charCodeAt(0)) },
          key,
        );
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }, fixture);
  await page.keyboard.press('h');
  await page.locator('.mp-go').press('Enter');
  await page.locator('.mp-ghost').waitFor();
  assert.match(await page.locator('.mp-ghost').innerText(), /ON/);
  assert.deepEqual(
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), fixture.key),
    fixture.best,
  );
  await page.keyboard.down('w');
  await page.waitForFunction(() => !!window.zipSession?.renderer['playback']?.lap);
  await page.keyboard.up('w');
  const restored = await page.evaluate(() => {
    const lap = window.zipSession!.renderer['playback']!.lap!;
    return { time: lap.time, samples: Array.from(lap.samples) };
  });
  assert.equal(restored.time, fixture.best.time);
  assert.equal(hash(Buffer.from(Int32Array.from(restored.samples).buffer)), fixture.samples);
  await page.screenshot({ path: join(folder, 'restored.png') });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '산길 메뉴' }).press('Enter');
  await page.locator('.mp-screen').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.title-track').waitFor();
  await page.keyboard.press('c');
  await page.locator('.ct-menu').waitFor();
  // The archived save last selected Comfort. Its GP lap belongs to Sport.
  const best = page.locator('.ct-measures>div:last-child b');
  assert.equal(await page.locator('.ct-mode [aria-pressed=true]').innerText(), 'Comfort');
  assert.equal(await best.innerText(), formatTime(Infinity));
  await page.locator('.ct-mode').getByRole('button', { name: 'Sport', exact: true }).press('Enter');
  const time = await best.innerText();
  assert.equal(time, formatTime(before.time));
  await page.screenshot({ path: join(folder, 'gp.png') });
  await page.locator('.ct-back').press('Enter');
  await page.locator('.title-pass').waitFor();
  assert.deepEqual(await gp(page, false), before);
  return {
    gp: before,
    display: time,
    mountain: {
      key: fixture.key,
      time: restored.time,
      ghost: fixture.sha,
      samples: fixture.samples,
    },
  };
}
