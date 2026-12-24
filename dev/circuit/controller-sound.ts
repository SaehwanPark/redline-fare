import assert from 'node:assert/strict';
import type { Browser } from 'playwright';
import { SETTINGS_KEY } from '../../src/settings-store';
import { installPad } from './gamepad';
import { candidateRun } from '../art/served';

// Playwright evaluate() can grant user activation. Drive the first two screens
// from the document itself so that Chrome really enforces its autoplay rules.
export async function checkControllerAudio(browser: Browser, url: string, fallback: boolean) {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const proof = candidateRun(page, url);
  try {
    const { tap } = await installPad(page);
    await page.addInitScript(
      ({ key, fallback }) => {
        if (fallback) Object.defineProperty(navigator, 'gpu', { value: undefined });
        localStorage.setItem(key, JSON.stringify({ language: fallback ? 'en' : 'ko' }));
        window.AudioContext = new Proxy(AudioContext, {
          construct(Context, args) {
            const ctx = new Context(...args);
            document.body.dataset.audio = ctx.state;
            ctx.addEventListener('statechange', () => {
              document.body.dataset.audio = ctx.state;
            });
            return ctx;
          },
        });
        let sent = 0;
        const poll = setInterval(() => {
          if (sent === 2) {
            if (!document.querySelector('.ct-sound')) return;
            console.log(
              'controller audio',
              navigator.userActivation.hasBeenActive,
              document.body.dataset.audio,
            );
            clearInterval(poll);
            return;
          }
          const selector = sent === 0 ? '.title-track' : '.ct-menu';
          if (!document.querySelector(selector)) return;
          const button = navigator.getGamepads()[0]!.buttons[sent === 0 ? 2 : 9]!;
          Object.assign(button, { pressed: true, value: 1 });
          setTimeout(() => Object.assign(button, { pressed: false, value: 0 }), 100);
          sent++;
        }, 250);
      },
      { key: SETTINGS_KEY, fallback },
    );
    const [state] = await Promise.all([
      page.waitForEvent('console', {
        predicate: (m) => m.text().startsWith('controller audio'),
        timeout: 12000,
      }),
      page.goto(url),
    ]);
    assert.equal(state.text(), 'controller audio false suspended');
    await page.waitForSelector('body[data-audio="suspended"] .ct-enable', { timeout: 12000 });
    assert.match(await page.innerText('.ct-enable'), fallback ? /Click/ : /클릭/);
    // The live HUD may replace the node between Playwright's stability
    // checks. Hit the visible control with a real pointer and verify playback.
    const point = await page.locator('.ct-enable').evaluate((button) => {
      const rect = button.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      if (!button.contains(document.elementFromPoint(x, y))) throw Error('Sound button obscured');
      return { x, y };
    });
    await page.mouse.click(point.x, point.y, { delay: 150 });
    const playing = 'body[data-audio="running"] .ct-sound[aria-pressed="false"]';
    await page.waitForSelector(playing, { timeout: 4000 });
    await tap(8);
    await page.waitForSelector('body[data-audio="closed"] .ct-menu');
    // A prior click now permits controller-only entry with sound.
    await tap(9);
    await page.waitForSelector(playing, { timeout: 4000 });
    await tap(11);
    await page.waitForSelector('.ct-sound[aria-pressed="true"]');
    return await proof?.();
  } finally {
    await page.close();
  }
}
