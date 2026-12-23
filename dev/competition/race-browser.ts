import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core';
import { CircuitDriver } from '../../src/core/competition/driver';
import { Race, oneMake } from '../../src/core/competition/race';
import { raceGrid } from '../../src/core/competition/grid';
import { raceChoice } from '../../src/shared/circuit/grid';
import { circuitLayout } from '../../src/shared/circuit/track';
import { circuitPreset, parseSetup } from '../../src/shared/circuit/setup';
import { formatTime } from '../../src/shared/circuit/timing';
import { candidateRun } from '../art/served';
import { chromeBuild } from '../browser/production';
import { installClock, saveKey } from '../browser/keyboard';
import { installDrawCounter } from '../browser/draw-calls';
import { navigatorFor, play, waitFor } from '../legends/browser-input';
import { installPad } from '../circuit/gamepad';
import { readTrack } from '../legends/run';
import { sourceRevision } from '../headless/revision';

const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/30/finish';
mkdirSync(dir, { recursive: true });
const track = readTrack('gp'),
  spec = circuitPreset(parseSetup({}));
const mixed = process.argv.includes('--mixed');
const suffix = mixed ? '-mixed-finish' : '-finish';
const entries = mixed
  ? raceGrid(track, parseSetup({}), {
      ...raceChoice('gp'),
      laps: 1,
      count: 8,
      format: 'open',
      start: 'rolling',
      position: 'middle',
    })
  : oneMake(track, spec, 'Sport');
async function record() {
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, entries[0]!.start),
    drivingMode: 'Sport',
    seed: 71,
  });
  try {
    sim.loadPreset(spec, true);
    const race = new Race(sim, track, entries, 1, 71);
    const { field, board } = race;
    const { pace, style } = entries[0]!;
    const driver = new CircuitDriver(track, 71, pace, style);
    const axes: number[] = [];
    // Keep device flags on the simulated gamepad. The automatic rolling
    // start and post-finish pilot have their own analog steering state.
    const u = { ...driver.input };
    let digital = true;
    while (!race.over) {
      if (!race.countdown && !race.results) Object.assign(u, driver.drive(field.cars, 0));
      else {
        u.throttle = race.countdown ? 1 : 0;
        u.steer = u.brake = 0;
      }
      const axis = u.steer ? -Math.sign(u.steer) * (0.12 + 0.88 * Math.abs(u.steer)) : 0;
      u.steer =
        Math.abs(axis) <= 0.12 ? 0 : -Math.sign(axis) * ((Math.abs(axis) - 0.12) / (1 - 0.12));
      if (u.steer) digital = false;
      u.isDigitalSteer = digital;
      if (!u.steer && u.throttle <= 0.05 && u.brake <= 0.05) u.throttle = u.brake = 0;
      axes.push(axis, u.throttle, u.brake);
      for (let i = 0; i < 6; i++) race.step(u);
      assert(race.ticks < 72000);
    }
    assert.equal(board.pending, 0);
    assert(race.progress.every((p) => !p.fault && p.finish > 0));
    return {
      axes,
      times: Array.from(board.order, (j) => formatTime(race.progress[j]!.finish / 120)),
      rank: board.rank[0],
      ticks: race.ticks,
    };
  } finally {
    sim.dispose();
  }
}
const { axes, ...expected } = await record();
await chromeBuild(async (browser, url, fallback) => {
  const backend = fallback ? 'webgl2' : 'webgpu';
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await installPad(page);
  await page.addInitScript(installClock, 50);
  await page.addInitScript(installDrawCounter, fallback);
  const proof = candidateRun(page, url);
  await page.goto(url);
  const nav = navigatorFor(page, 'analog');
  const before = await page.evaluate((k) => localStorage.getItem(k), saveKey);
  try {
    await nav.enter();
    await page.click('.ct-race');
    await page.click('.ct-grid-laps button:first-child');
    if (mixed) {
      await page.selectOption('.ct-count', '8');
      await page.selectOption('.ct-format', 'open');
      await page.selectOption('.ct-start-type', 'rolling');
      await page.selectOption('.ct-place', 'middle');
    }
    await nav.launch();
    const stats = await play(page, { device: 'analog', axes });
    await waitFor(page, '.ct-finish');
    const times = await page.locator('.ct-finish tbody td:last-child').allInnerTexts();
    const rank = Number(await page.innerText('.ct-finish .ct-own td:first-child'));
    assert.deepEqual(times, expected.times);
    assert.equal(rank, expected.rank);
    assert.equal(await page.evaluate(() => !!window.drawCount.webgpu), !fallback);
    assert.deepEqual(
      await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes(':lap:'))),
      [],
    );
    await page.screenshot({ path: dir + '/' + backend + suffix + '.png' });
    await nav.press(1);
    await waitFor(page, '.ct-grid-laps');
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), saveKey), before);
    assert.deepEqual(errors, []);
    console.log(backend, rank, times, stats.calls);
    writeFileSync(
      dir + '/' + backend + suffix + '.json',
      JSON.stringify({
        candidate: await proof?.(),
        revision: sourceRevision(),
        chrome: browser.version(),
        backend,
        expected,
        times,
        rank,
        stats,
        errors,
      }),
    );
  } catch (e) {
    console.error(errors, await page.innerText('body'));
    await page.screenshot({ path: dir + '/' + backend + suffix + '-error.png' });
    throw e;
  } finally {
    await page.close();
  }
});
