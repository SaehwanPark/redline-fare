// The two short companion checks to the recorded S1 round. Neither replays
// the recording nor enters a new time trial in the candidate browser.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { rest, waitFor } from '../legends/browser-input';
import { priorLap } from './prior-lap';
import { candidate, dir, selectDuel } from './candidate';
import { gpTape } from './inputs';
import { roundChange } from './swap';
import { audible, testLevels, toCity } from './music';
import { click, select } from './watch';

async function swap() {
  const tape = await gpTape();
  await candidate('swap', 0, async (page, launch) => {
    await selectDuel(page, false);
    const shot = (key: string) => page.screenshot({ path: join(dir, 'gp-' + key + '.png') });
    await launch();
    const change = await roundChange(page, tape, shot);
    const toggles = [];
    for (const expected of [false, true]) {
      await page.keyboard.press('n');
      await rest(page);
      const state = await page.evaluate(() => ({
        enabled: window.zipSession!.renderer.guide!.enabled,
        pressed: document.querySelector('.ct-nav')!.getAttribute('aria-pressed'),
        round: window.duelBattle.judge.round,
        tick: window.duelBattle.ticks,
        backend: { ...window.drawCount },
      }));
      assert.equal(state.round, 2);
      assert.equal(state.enabled, expected);
      assert.equal(state.pressed, String(expected));
      assert(state.backend.webgl2 > 0 && !state.backend.webgpu);
      await shot(expected ? 'enabled' : 'disabled');
      toggles.push(state);
    }
    const end = await audible(page, 'last-apex.ogg', change.next.time);
    assert.equal(end.streams, 1);
    assert.deepEqual(end.events, change.next.events);
    return { change, toggles, end };
  });
}

async function race() {
  const snapshot = await priorLap();
  await candidate(
    'race',
    0,
    async (page, launch) => {
      const before = await snapshot(page, false);
      await click(page, '.ct-race');
      await select(page, '.ct-count', '2');
      await select(page, '.ct-place', 'front');
      assert.equal(await page.locator('.ct-music-level').inputValue(), '37');
      await launch();
      const start = await page.evaluate(() => {
        const g = window.duelRace;
        const pedal = navigator.getGamepads()[0]!.buttons[7]!;
        Object.assign(pedal, { pressed: true, value: 1 });
        return { countdown: g.countdown, size: g.field.entries.length, tick: g.ticks };
      });
      assert.equal(start.size, 2);
      assert(start.countdown > 0 && start.tick === 0);
      for (let i = 0; i < 12; i++) await rest(page, 24);
      const running = await page.evaluate(() => {
        const g = window.duelRace;
        Object.assign(navigator.getGamepads()[0]!.buttons[7]!, { pressed: false, value: 0 });
        window.drawCount.webgpu = window.drawCount.webgl2 = 0;
        window.replayKeys(['']);
        const v = window.zipSession!.sim.getSnapshot();
        return {
          ticks: g.ticks,
          speed: v.speedMs,
          contacts: v.totalCollisions,
          countdown: g.countdown,
          backend: { ...window.drawCount },
          hud: document.querySelector('.ct-race-clock')!.textContent,
        };
      });
      assert(running.speed > 0 && running.ticks > 0 && !running.countdown && !running.contacts);
      assert(
        running.backend.webgpu > 0 && running.backend.webgpu <= 100 && !running.backend.webgl2,
      );
      await page.screenshot({ path: join(dir, 'race-driving.png') });
      const levels = await testLevels(page, '60');
      await page.keyboard.press('p');
      await waitFor(page, '.ct-stop');
      await rest(page, 4);
      await page.screenshot({ path: join(dir, 'race-paused.png') });
      await click(page, '.ct-retire');
      await rest(page, 4);
      await waitFor(page, '.ct-result');
      const result = await page.locator('.ct-finish tbody tr').allTextContents();
      assert.equal(result.length, 2);
      await page.screenshot({ path: join(dir, 'race-result.png') });
      const home = await toCity(page);
      assert.equal(home.choice, '60');
      assert(Math.abs(home.city.gain - 0.37) < 0.002);
      const after = await snapshot(page, false);
      assert.deepEqual(before, after);
      return { start, running, levels, result, home, before, after };
    },
    async (page) => {
      await snapshot(page, true);
    },
  );
}

const which = process.argv[2] ?? 'both';
assert(['swap', 'race', 'both'].includes(which));
if (which !== 'race') await swap();
if (which !== 'swap') await race();
