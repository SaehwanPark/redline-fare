import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright';
import type { Battle } from '../../src/core/competition/battle';
import type { Race } from '../../src/core/competition/race';
import type { ProceduralAudioEngine } from '../../src/audio/audio-engine';
import type {} from '../art/zip-driver';
import type {} from './recorder';
import { installClock } from '../browser/keyboard';
import { installDrawCounter } from '../browser/draw-calls';
import { installPad } from '../circuit/gamepad';
import { framePeriod } from '../legends/browser-input';
import { SETTINGS_KEY } from '../../src/settings-store';

declare global {
  interface Window {
    duelBattle: Battle;
    duelRace: Race;
    duelEngine: ProceduralAudioEngine;
    duelCity: ProceduralAudioEngine;
  }
}

// Observe the locally served application with short-lived CDP probes.
// No built files, simulation state or game options are patched.
export async function observeContest(page: Page, url: string, dir: string, battleOnly = false) {
  assert.equal(new URL(url).hostname, '127.0.0.1');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Debugger.enable');
  const assets = join(dir, 'assets');
  const entry = (prefix: string, marker = '') => {
    const found = readdirSync(assets).filter(
      (f) =>
        f.startsWith(prefix + '-') &&
        f.endsWith('.js') &&
        (!marker || readFileSync(join(assets, f), 'utf8').includes(marker)),
    );
    assert.equal(found.length, 1);
    const file = found[0]!;
    return {
      url: new URL('assets/' + file, url).href,
      source: readFileSync(join(assets, file), 'utf8'),
    };
  };
  const main = entry('index'),
    battle = entry('circuit', '.judge=new ');
  async function bind({ url, source }: ReturnType<typeof entry>, pattern: RegExp, name: string) {
    const matches = [...source.matchAll(pattern)];
    assert.equal(matches.length, 1, String(pattern));
    const match = matches[0]!;
    const prefix = source.slice(0, match.index + match[0].length);
    await cdp.send('Debugger.setBreakpointByUrl', {
      url,
      lineNumber: prefix.split('\n').length - 1,
      columnNumber: prefix.length - prefix.lastIndexOf('\n') - 1,
      condition:
        '(window.' +
        name +
        '=' +
        (match[1] ?? 'this') +
        (name === 'duelEngine' ? ',window.duelCity??=this' : '') +
        ',false)',
    });
  }
  await bind(main, /(?=let\{sim:[\w$]+,renderer:[\w$]+\}=([\w$]+)[,;])/g, 'zipSession');
  await bind(main, /setMix\([\w$]+\)\{(?=this\.mix\.master=)/g, 'duelEngine');
  await bind(battle, /(?=this\.judge=new [\w$]+\()/g, 'duelBattle');
  if (!battleOnly)
    await bind(entry('circuit-session'), /(?=this\.board=new [\w$]+\()/g, 'duelRace');
  return async () => {
    await cdp.send('Debugger.disable');
    await cdp.detach();
  };
}

export async function watch(
  page: Page,
  url: string,
  dir: string,
  fallback: boolean,
  radio: number,
  muted = false,
) {
  const detach = await observeContest(page, url, dir);
  await installPad(page);
  await page.addInitScript(installClock, framePeriod);
  await page.addInitScript(installDrawCounter, fallback);
  await page.addInitScript(
    ({ key, radio, muted }) => {
      localStorage.setItem(
        key,
        JSON.stringify({ language: 'ko', muted, mix: { radio }, graphics: 'quality' }),
      );
    },
    { key: SETTINGS_KEY, radio, muted },
  );
  return detach;
}

export const click = (page: Page, selector: string) =>
  page.evaluate((s) => document.querySelector<HTMLElement>(s)!.click(), selector);

export async function select(page: Page, selector: string, value: string) {
  await page.evaluate(
    ({ selector, value }) => {
      const el = document.querySelector<HTMLSelectElement>(selector)!;
      el.value = value;
      if (el.value !== value) throw Error(selector + ' missing ' + value);
      el.dispatchEvent(new Event('change', { bubbles: true }));
    },
    { selector, value },
  );
  assert.equal(await page.locator(selector).inputValue(), value);
}

// Install as a page callback. Only the controls, draw counter and microphone-
// free recording clock change. Return the positions actually seen in Chrome.
export function playFrames({ pads, frame }: { pads: number[][]; frame: number }) {
  const pad = navigator.getGamepads()[0]!;
  const game = window.duelBattle;
  const rows = [];
  for (const u of pads) {
    if (window.duelAudio) window.duelAudio.info.frame = frame++;
    Object.assign(pad.axes, { 0: u[0] });
    for (const [button, value] of [
      [7, u[1]!],
      [6, u[2]!],
      [0, u[3]!],
    ] as const)
      Object.assign(pad.buttons[button]!, { pressed: value > 0, value });
    window.drawCount.webgpu = window.drawCount.webgl2 = 0;
    window.replayKeys(['']);
    const v = window.zipSession!.sim.getSnapshot();
    const a = game.progress[0]!,
      b = game.progress[1]!;
    const { x, y, z } = v.position;
    rows.push({
      tick: game.ticks,
      player: a.distance,
      opponent: b.distance,
      gear: v.gear,
      shown: document.querySelector('.ct-speed .hud-gear,.ct-speed i')?.textContent ?? null,
      cue: v.tireCue,
      speed: v.speedMs,
      kerb: v.wheels.reduce((n, w, i) => n + (w.grounded && w.surface === 'kerb' ? 1 << i : 0), 0),
      contacts: v.totalCollisions,
      pass: game.judge.validPass,
      x,
      y,
      z,
      other: game.field.cars[1]!.loc.lateral,
      side: game.field.cars[0]!.loc.lateral,
      voices: window.duelEngine.getActiveVoiceCount(),
      webgl2: window.drawCount.webgl2,
      webgpu: window.drawCount.webgpu,
    });
  }
  return rows;
}
