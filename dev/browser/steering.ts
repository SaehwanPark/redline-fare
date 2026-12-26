import { useLicense } from './licensed';
import assert from 'node:assert/strict';
import type { Browser } from 'playwright';
import { SETTINGS_KEY } from '../../src/settings-store';
import { installClock, frameMs } from './keyboard';

// Compare the response to identical commands on the flat test track.
// The only observation is the production lateral G readout.
async function sample(
  browser: Browser,
  url: string,
  fallback: boolean,
  scheme: 'keyboard' | 'mouse_steer',
  rate: number,
  response = 100,
) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  try {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.addInitScript(installClock, frameMs);
    await page.addInitScript(
      ({ key, scheme, rate, fallback, response }) => {
        if (fallback) Object.defineProperty(navigator, 'gpu', { value: undefined });
        localStorage.setItem(
          key,
          JSON.stringify({
            language: 'en',
            scheme,
            muted: true,
            keyboard: rate,
            mouse: rate,
            assists: { response },
          }),
        );
      },
      { key: SETTINGS_KEY, scheme, rate, fallback, response },
    );
    await useLicense(page);
    await page.goto(new URL('?track=whitebox', url).href);
    await page.locator('.hud-speed').waitFor({ state: 'attached' });
    for (const name of ['Quick controls', 'Perf']) {
      await page
        .getByRole('button', { name, exact: true })
        .evaluate((button: HTMLButtonElement) => button.click());
    }
    const result = await page.evaluate(async (mouse) => {
      window.replayKeys(Array<string>(42).fill('W'));
      if (mouse) {
        document
          .querySelector('#canvas-root canvas')!
          .dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, buttons: 1 }));
        window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, movementX: -185 }));
      }
      const lateral = [];
      for (const frames of [1, 6]) {
        // Let wall-clock throttling expire before each measurement.
        for (let i = 1; i < frames; i++) {
          if (mouse)
            window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, movementX: -1 }));
          window.replayKeys([mouse ? 'W' : 'WA']);
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
        window.replayKeys([mouse ? 'W' : 'WA']);
        lateral.push(
          Math.abs(parseFloat(document.querySelector('.hud-g-readout strong')!.textContent!)),
        );
      }
      return { initial: lateral[0]!, held: lateral[1]! };
    }, scheme === 'mouse_steer');
    assert.deepEqual(errors, []);
    return result;
  } finally {
    await page.close();
  }
}

export async function checkSteering(browser: Browser, url: string, fallback: boolean) {
  const checks = [];
  for (const scheme of ['keyboard', 'mouse_steer'] as const) {
    const slow = await sample(browser, url, fallback, scheme, 50);
    const fast = await sample(browser, url, fallback, scheme, 150);
    assert(fast.initial > slow.initial && slow.initial > 0, JSON.stringify({ scheme, slow, fast }));
    // With less tyre saturation the two paths now carry different speed and yaw
    // at 350 ms. Check sustained lateral force here and full lock at rest below.
    assert(slow.held > 0 && fast.held > 0);
    if (scheme === 'mouse_steer') assert(fast.held > slow.held);
    const gentle = await sample(browser, url, fallback, scheme, 100, 50);
    const sharp = await sample(browser, url, fallback, scheme, 100, 150);
    assert(
      sharp.initial > gentle.initial && gentle.initial > 0,
      JSON.stringify({ scheme, gentle, sharp }),
    );
    checks.push({ scheme, slow, fast, gentle, sharp });
  }
  return checks;
}

/** Use trusted clicks to obtain the real browser lock. Replay exact deltas on both paths. */
export async function checkMouseGauge(
  browser: Browser,
  url: string,
  fallback: boolean,
  prefix: string,
) {
  for (const drag of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    page.setDefaultTimeout(5000);
    try {
      await page.addInitScript(
        ({ key, fallback, drag }) => {
          if (fallback) Object.defineProperty(navigator, 'gpu', { value: undefined });
          if (drag)
            Element.prototype.requestPointerLock = () => Promise.reject(new Error('Denied'));
          localStorage.setItem(
            key,
            JSON.stringify({
              language: 'en',
              scheme: 'mouse_steer',
              keyboard: drag ? 50 : 150,
              muted: true,
            }),
          );
        },
        { key: SETTINGS_KEY, fallback, drag },
      );
      await useLicense(page);
      await page.goto(url);
      await page.locator('.title-city').click();
      await page.locator('.title-drive').click();
      const gauge = page.locator('.hud-steering');
      await gauge.waitFor();
      if (drag) {
        await page.mouse.move(400, 240);
        await page.mouse.down();
      } else await page.waitForFunction(() => document.pointerLockElement !== null);
      // Keep feeding horizontal motion while measuring full lock. A single
      // movement now unwinds before the wheels can travel between both limits.
      const hold = (direction: number) =>
        page.evaluate((direction) => {
          window.dispatchEvent(
            new MouseEvent('mousemove', { buttons: 1, movementX: 1200 * direction }),
          );
          return window.setInterval(() => {
            window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, movementX: direction }));
          }, 25);
        }, direction);
      const release = (id: number) => page.evaluate((id) => window.clearInterval(id), id);
      const wait = (mouse: string, wheel: string) =>
        page.waitForFunction(
          ([m, w]) => {
            const rows = document.querySelectorAll('.hud-steering > div');
            return rows[0]?.textContent?.includes(m!) && rows[1]?.textContent?.includes(w!);
          },
          [mouse, wheel],
        );
      const right = await hold(1);
      await wait('→ 100%', '→ 35.0°');
      await page.keyboard.down('a');
      await wait('→ 100%', '← 35.0°');
      await page.screenshot({ path: prefix + (drag ? '-drag' : '-lock') + '.png' });
      assert(
        await gauge.evaluate((node) => {
          const box = node.getBoundingClientRect();
          return Array.from(document.querySelectorAll('.hud-tacho,.hud-map,.hud-top-row')).every(
            (other) => {
              const b = other.getBoundingClientRect();
              return (
                b.right <= box.left ||
                b.left >= box.right ||
                b.bottom <= box.top ||
                b.top >= box.bottom
              );
            },
          );
        }),
      );
      await release(right);
      await wait('· 0%', '← 35.0°');
      await page.keyboard.up('a');
      const left = await hold(-1);
      await wait('← 100%', '← 35.0°');
      await release(left);
      await wait('· 0%', '· 0.0°');
      const again = await hold(1);
      await wait('→ 100%', '→ 35.0°');
      await release(again);
      if (drag) {
        await page.mouse.up();
        await page.keyboard.press('p');
      } else await page.evaluate(() => document.exitPointerLock());
      await page.getByRole('button', { name: 'Resume', exact: true }).click();
      if (!drag) await page.waitForFunction(() => document.pointerLockElement !== null);
      await wait('· 0%', '· 0.0°');
    } finally {
      await page.close();
    }
  }
}
