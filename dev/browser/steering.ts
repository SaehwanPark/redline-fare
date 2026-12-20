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
) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  try {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.addInitScript(installClock, frameMs);
    await page.addInitScript(
      ({ key, scheme, rate, fallback }) => {
        if (fallback) Object.defineProperty(navigator, 'gpu', { value: undefined });
        localStorage.setItem(
          key,
          JSON.stringify({ scheme, muted: true, keyboard: rate, mouse: rate }),
        );
      },
      { key: SETTINGS_KEY, scheme, rate, fallback },
    );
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
        if (frames > 1) window.replayKeys(Array<string>(frames - 1).fill(mouse ? 'W' : 'WA'));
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
    if (scheme === 'keyboard') assert.equal(slow.held, fast.held);
    else assert(fast.held > slow.held);
    checks.push({ scheme, slow, fast });
  }
  return checks;
}
