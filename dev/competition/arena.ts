import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { candidateRun } from '../art/served';
import { chromeBuild } from '../browser/production';
import { installClock, saveKey } from '../browser/keyboard';
import { installDrawCounter } from '../browser/draw-calls';
import { framePeriod, navigatorFor, rest, waitFor } from '../legends/browser-input';
import { sourceRevision } from '../headless/revision';
import { SETTINGS_KEY } from '../../src/settings-store';
import { installPad } from '../circuit/gamepad';
import { devices, type Device } from '../circuit/devices';

export function arenaControls(page: Page, device: Device, prefix: string) {
  const pad = device === 'analog',
    keys = device === 'keyboard';
  const nav = navigatorFor(page, device);
  const shot = (step: string) => page.screenshot({ path: prefix + '-' + step + '.png' });
  async function focus(selector: string) {
    for (let i = 0; i < 55; i++) {
      if (await page.evaluate((s) => document.activeElement?.matches(s), selector)) return;
      if (pad) await nav.press(13);
      else await page.keyboard.press('Tab');
    }
    throw Error('Could not reach ' + selector);
  }
  async function button(selector: string) {
    if (!pad && !keys) return page.click(selector);
    await focus(selector);
    if (pad) await nav.press(0);
    else await page.keyboard.press('Enter');
  }
  async function select(selector: string, index: number) {
    if (!pad && !keys) await page.selectOption(selector, { index });
    else {
      await focus(selector);
      const current = await page
        .locator(selector)
        .evaluate((el) => (el as HTMLSelectElement).selectedIndex);
      if (pad) {
        for (let i = 0; i < Math.abs(index - current); i++)
          await nav.press(index < current ? 14 : 15);
      } else if (index !== current) {
        const label = await page
          .locator(selector + ' option')
          .nth(index)
          .innerText();
        if (/^[가-힣]/.test(label)) {
          // Playwright's insertText cannot drive native select typeahead.
          const cdp = await page.context().newCDPSession(page);
          try {
            for (const key of label.split(' · ')[0]!)
              await cdp.send('Input.dispatchKeyEvent', { type: 'char', text: key, key });
          } finally {
            await cdp.detach();
          }
        } else await page.keyboard.type(label.split(' · ')[0]!);
      }
    }
    assert.equal(
      await page.locator(selector).evaluate((el) => (el as HTMLSelectElement).selectedIndex),
      index,
    );
  }
  async function throttle(n: number) {
    await page.evaluate(
      ({ pad, n }) => {
        const rt = pad ? navigator.getGamepads()[0]!.buttons[7]! : null;
        if (rt) Object.assign(rt, { pressed: true, value: 1 });
        window.replayKeys(Array(n).fill(pad ? '' : 'W'));
        if (rt) Object.assign(rt, { pressed: false, value: 0 });
      },
      { pad, n },
    );
    await rest(page);
  }
  async function fits(root: string) {
    assert(
      await page.evaluate((s) => {
        const container = document.querySelector(s)!;
        return (
          container.scrollHeight <= innerHeight &&
          Array.from(container.querySelectorAll('button,select')).every((el) => {
            const b = el.getBoundingClientRect();
            return b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight;
          })
        );
      }, root),
      root,
    );
  }
  return { page, pad, keys, nav, button, select, throttle, fits, shot };
}

export async function arenaTest(
  name: string,
  run: (controls: ReturnType<typeof arenaControls>, i: number, en: boolean) => Promise<object>,
) {
  const dir = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/competition/' + name;
  mkdirSync(dir, { recursive: true });
  await chromeBuild(async (browser, url, fallback) => {
    const backend = fallback ? 'webgl2' : 'webgpu',
      rows = [];
    for (const language of ['ko', 'en'])
      for (const [i, device] of devices.entries()) {
        const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
        page.setDefaultTimeout(9000);
        const errors: string[] = [],
          requests: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('console', (m) => {
          if (m.type() === 'error') errors.push(m.text());
        });
        page.on('request', (r) => {
          if (r.url().includes('/ghosts/')) requests.push(r.url());
        });
        const controls = arenaControls(
          page,
          device,
          dir + '/' + [backend, language, device, name].join('-'),
        );
        const saved = () =>
          page.evaluate(() =>
            Object.entries(localStorage)
              .filter(
                ([k]) =>
                  k !== 'drive-lets-drive:circuit:v1' &&
                  !k.startsWith('drive-lets-drive:competition:'),
              )
              .sort(),
          );
        try {
          if (controls.pad) await installPad(page);
          await page.addInitScript(installClock, framePeriod);
          await page.addInitScript(installDrawCounter, fallback);
          await page.addInitScript(
            ({ key, settings, language, i, mode }) => {
              localStorage.setItem(settings, JSON.stringify({ language, muted: false }));
              localStorage.setItem(
                'drive-lets-drive:circuit:v1',
                JSON.stringify({
                  id: ['gp', 'north', 'south'][i],
                  time: language === 'en' ? 'late_night' : 'midday',
                  group: language === 'en' ? 'legends' : 'road',
                  mode,
                  legend: ['one', 'evo', 'idr'][i],
                }),
              );
              localStorage.setItem('drive-lets-drive:lap:gp:sentinel', 'prior record');
              if (i === 2) {
                const write = Storage.prototype.setItem;
                Storage.prototype.setItem = function (k, v) {
                  if (k === 'drive-lets-drive:circuit:v1')
                    throw new DOMException('Full', 'QuotaExceededError');
                  write.call(this, k, v);
                };
              }
              if (!localStorage.getItem(key))
                localStorage.setItem('drive-lets-drive:unrelated', 'retained');
            },
            {
              settings: SETTINGS_KEY,
              key: saveKey,
              language,
              i,
              mode: name === 'grid' ? 'Comfort' : 'Sport',
            },
          );
          const proof = candidateRun(page, url);
          await page.goto(url);
          await controls.nav.enter();
          const before = await saved();
          const result = await run(controls, i, language === 'en');
          await waitFor(page, '.ct-menu');
          assert.equal(await page.evaluate(() => !!window.drawCount.webgpu), !fallback);
          assert.deepEqual(await saved(), before);
          assert.deepEqual(requests, []);
          assert.deepEqual(errors, []);
          rows.push({ candidate: await proof?.(), language, device, ...result, errors });
          console.log(backend, language, device, JSON.stringify(result));
        } catch (e) {
          console.error(errors, await page.innerText('body'));
          await controls.shot('error');
          throw e;
        } finally {
          await page.close();
        }
      }
    writeFileSync(
      dir + '/' + backend + '-' + name + '.json',
      JSON.stringify({ revision: sourceRevision(), chrome: browser.version(), backend, rows }),
    );
  });
}
