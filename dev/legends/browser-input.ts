import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { type Controls } from './inputs';
import { legendPreset, legends } from '../../src/shared/circuit/legends';
import { courses } from '../../src/shared/circuit/setup';
import { type Device } from '../circuit/devices';
import type {} from '../browser/keyboard';
import type {} from '../browser/draw-calls';

export const framePeriod = 16.666667;
export const waitFor = (page: Page, selector: string) =>
  page.waitForFunction((s) => !!document.querySelector(s), selector, {
    polling: 35,
    timeout: 16000,
  });
export const rest = (page: Page, n = 6) =>
  page.evaluate((n) => window.replayKeys(Array(n).fill('')), n);

export function navigatorFor(page: Page, device: Device) {
  const pad = device === 'analog',
    keyboard = device === 'keyboard';
  const press = async (button: number) => {
    await page.evaluate((i) => {
      const b = navigator.getGamepads()[0]!.buttons[i]!;
      Object.assign(b, { pressed: true, value: 1 });
      window.replayKeys(['']);
      Object.assign(b, { pressed: false, value: 0 });
      window.replayKeys(['']);
    }, button);
  };
  async function focus(selector: string) {
    for (let i = 0; i < 45; i++) {
      if (await page.evaluate((s) => document.activeElement?.matches(s), selector)) return;
      await page.keyboard.press('Tab');
    }
    throw Error('Unreachable control ' + selector);
  }
  async function button(selector: string) {
    if (keyboard) {
      await focus(selector);
      await page.keyboard.press('Enter');
    } else await page.click(selector);
  }
  async function select(selector: string, n: number) {
    if (keyboard) {
      await focus(selector);
      const text = await page
        .locator(selector + ' option')
        .nth(n)
        .innerText();
      await page.keyboard.type(text.split(' · ')[0]!);
    } else await page.locator(selector).selectOption({ index: n });
  }
  async function enter() {
    await waitFor(page, '.title-track');
    if (pad) await press(2);
    else if (keyboard) await page.keyboard.press('c');
    else await page.click('.title-track');
    await waitFor(page, '.ct-menu');
    await rest(page);
  }
  async function choose(t: Controls, section?: number) {
    const route = courses.findIndex((c) => c.id === t.id);
    const model = legends.indexOf(t.car);
    if (pad) {
      await press(13);
      await press(12);
      await press(14);
      await press(13);
      for (let i = 0; i < route; i++) await press(15);
      await press(13);
      if (section !== undefined) {
        await press(14);
        await press(13);
        for (let i = 0; i < section; i++) await press(15);
      }
      await press(13);
      for (let i = 0; i < model; i++) await press(15);
    } else {
      await button('.ct-roster button:last-child');
      await button('.ct-routes button:nth-child(' + (route + 1) + ')');
      if (section !== undefined) {
        await button('.ct-setup>.ct-choice:first-child button:nth-child(3)');
        await select('.ct-section select', section);
      }
      await select('.ct-selects:not(.ct-section) label:first-child select', model);
    }
    const selected = await page.locator('.ct-selects:not(.ct-section) select').first().inputValue();
    assert.equal(selected, t.car, legendPreset(t.car).name);
    assert.equal(await page.locator('.ct-track-name h1').textContent(), courses[route]!.name);
    if (section !== undefined)
      assert.equal(await page.locator('.ct-section select').inputValue(), String(section));
    assert(
      await page.evaluate(
        () =>
          !document.querySelector('.ct-part,.ct-mode') &&
          document.querySelector('.ct-menu')!.scrollHeight <= innerHeight &&
          document.querySelector('.ct-go')!.getBoundingClientRect().bottom <= innerHeight,
      ),
    );
  }
  async function launch() {
    if (pad) await press(9);
    else await button('.ct-go');
    await waitFor(page, '.ct-live');
    await rest(page);
  }
  async function retry() {
    if (pad) await press(3);
    else if (keyboard) await page.keyboard.press('r');
    else await page.click('.ct-result .ct-go');
    await waitFor(page, '.ct-hint');
    await rest(page);
  }
  async function attack() {
    if (pad) {
      await press(13);
      if (!(await page.evaluate(() => document.activeElement?.matches('.ct-to-attack'))))
        await press(13);
      await press(0);
    } else await button('.ct-to-attack');
    await waitFor(page, '.ct-sectors');
    await rest(page);
  }
  async function pause() {
    if (pad) await press(9);
    else if (keyboard || (await page.evaluate(() => !!document.pointerLockElement)))
      await page.keyboard.press('Escape');
    else await page.click('.ct-buttons>button:last-child');
    await waitFor(page, '.ct-stop');
  }
  async function leave() {
    if (pad) await press(8);
    else await button('.ct-stop button:last-child');
    await waitFor(page, '.ct-menu');
  }
  async function ghost() {
    if (pad) await press(2);
    else if (keyboard || (await page.evaluate(() => !!document.pointerLockElement)))
      await page.keyboard.press('g');
    else await page.click('.ct-ghost');
    await rest(page);
  }
  return { enter, choose, launch, retry, attack, pause, leave, ghost, press };
}

export async function play(page: Page, tape: Pick<Controls, 'device' | 'axes'>) {
  const start = Date.now();
  let calls = 0;
  if (tape.device === 'mouse') {
    await page.mouse.move(400, 230);
    await page.mouse.down();
  }
  for (let i = 0; i < tape.axes.length; i += 900) {
    const info = await page.evaluate(
      ({ device, axes }) => {
        const counter = window.drawCount;
        const pad = device === 'analog' ? navigator.getGamepads()[0]! : null;
        let max = 0;
        for (let j = 0; j < axes.length; j += 3) {
          const axis = axes[j]!,
            gas = axes[j + 1]!,
            brake = axes[j + 2]!;
          let keys = '';
          if (pad) {
            Object.assign(pad.axes, { 0: axis });
            Object.assign(pad.buttons[7]!, { value: gas, pressed: gas > 0 });
            Object.assign(pad.buttons[6]!, { value: brake, pressed: brake > 0 });
          } else {
            keys = (gas ? 'W' : '') + (brake ? 'S' : '');
            if (device === 'keyboard') keys += axis > 0 ? 'A' : axis < 0 ? 'D' : '';
            else if (axis)
              window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, movementX: axis }));
          }
          const before = counter.webgpu + counter.webgl2;
          window.replayKeys([keys]);
          max = Math.max(max, counter.webgpu + counter.webgl2 - before);
        }
        return {
          max,
          fault: document.querySelector('.ct-fault')?.textContent,
          clock: document.querySelector('.ct-clock')?.textContent,
        };
      },
      { device: tape.device, axes: tape.axes.slice(i, i + 900) },
    );
    assert(
      !info.fault && info.max > 0 && info.max <= 100,
      JSON.stringify({ frame: i / 3, ...info }),
    );
    calls = Math.max(calls, info.max);
  }
  if (tape.device === 'mouse') await page.mouse.up();
  if (tape.device === 'analog')
    await page.evaluate(() => {
      const pad = navigator.getGamepads()[0]!;
      Object.assign(pad.axes, { 0: 0 });
      for (const i of [6, 7]) Object.assign(pad.buttons[i]!, { value: 0, pressed: false });
    });
  await rest(page);
  return { calls, frames: tape.axes.length / 3, seconds: (Date.now() - start) / 1000 };
}
