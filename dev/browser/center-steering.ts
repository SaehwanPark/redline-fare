import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import type { Page } from 'playwright';
import { SETTINGS_KEY } from '../../src/settings-store';
import { installDrawCounter } from './draw-calls';
import { installClock } from './keyboard';
import { chromeBuild } from './production';
import { useLicense } from './licensed';

const folder = 'artifacts/browser/center-steering';
mkdirSync(folder, { recursive: true });

async function read(page: Page, frames: number, dx = 0) {
  return page.evaluate(
    ({ frames, dx }) => {
      window.dispatchEvent(
        new MouseEvent('mousemove', { movementX: dx, movementY: 10, buttons: 1 }),
      );
      for (let i = 0; i < frames; i++) {
        window.replayKeys(['']);
        const warning = document.querySelector('.dc-tires b');
        if (warning) throw Error('Tire warning during steering return ' + warning.textContent);
      }
      const rows = document.querySelectorAll<HTMLElement>('.hud-steering .steering-axis i');
      if (rows.length !== 2) throw Error('Missing steering readout');
      return {
        speed: Number(document.querySelector('.dc-speed > b')?.textContent),
        mouse: Math.round(2 * parseFloat(rows[0]!.style.left) - 100),
        wheel: (parseFloat(rows[1]!.style.left) - 50) * 0.8,
      };
    },
    { frames, dx },
  );
}

await chromeBuild(async (browser, url, fallback) => {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await useLicense(page);
    await page.addInitScript(
      ({ key, language }) => {
        localStorage.setItem(key, JSON.stringify({ scheme: 'mouse_steer', language }));
        Element.prototype.requestPointerLock = () => Promise.reject(new Error('Drag only'));
      },
      { key: SETTINGS_KEY, language: fallback ? 'en' : 'ko' },
    );
    await page.addInitScript(installClock, 50);
    await page.addInitScript(installDrawCounter, fallback);
    await page.goto(url + '?center=practice&subject=free&surface=asphalt&skip=1');
    const gauge = page.locator('.dc .hud-steering');
    await gauge.waitFor({ state: 'attached' });
    const center = await read(page, 10);
    assert.equal(center.mouse, 0);
    assert(Math.abs(center.wheel) < 0.05);
    // In mouse mode a released key should still return like a key. Match
    // its angle with a simulated Gamepad API axis and check both directions.
    for (const sign of [-1, 1]) {
      const key = sign < 0 ? 'a' : 'd';
      await page.keyboard.down(key);
      const keyed = await read(page, 2);
      await page.keyboard.up(key);
      assert(keyed.wheel * sign > 15);
      assert(Math.abs((await read(page, 2)).wheel) < 0.05);
      const pad = await page.evaluateHandle((x) => {
        const device = { connected: true, axes: [x], buttons: [] };
        Object.defineProperty(navigator, 'getGamepads', {
          configurable: true,
          value() {
            return [device];
          },
        });
        return device;
      }, sign * 0.6);
      const analog = await read(page, 2);
      assert(Math.abs(analog.wheel - keyed.wheel) < 1);
      await pad.evaluate((device) => {
        device.axes[0] = 0;
      });
      const returning = await read(page, 2);
      assert(returning.wheel * sign > 0.5 && returning.wheel * sign < 2);
      assert(Math.abs((await read(page, 4)).wheel) < 0.05);
      await page.evaluate(() => Reflect.deleteProperty(navigator, 'getGamepads'));
      await pad.dispose();
    }
    await page.mouse.move(400, 245);
    await page.mouse.down();
    const first = await read(page, 1, 300);
    assert.equal(first.mouse, 54);
    assert(first.wheel > 0 && first.wheel < 20);
    const idle = await read(page, 1);
    assert(idle.mouse < first.mouse && idle.mouse > 0);
    const labels = await gauge.innerText();
    assert(
      labels.includes(fallback ? 'Mouse' : '마우스') &&
        labels.includes(fallback ? 'Wheels' : '앞바퀴'),
    );
    for (const width of [800, 1280, 640, 500]) {
      // A native resize clears the GPU canvas. Deliver the next controlled
      // frame only after Chrome and the renderer have handled that resize.
      if (width !== page.viewportSize()?.width) {
        const resized = await page.evaluateHandle(() => ({
          done: new Promise<void>((resolve) =>
            window.addEventListener('resize', () => resolve(), { once: true }),
          ),
        }));
        await page.setViewportSize({ width, height: width === 1280 ? 720 : 500 });
        await resized.evaluate(({ done }) => done);
        await resized.dispose();
      }
      await read(page, 1, 12);
      assert(
        await gauge.evaluate((node) => {
          const box = node.getBoundingClientRect();
          return (
            box.left >= 0 &&
            box.right <= innerWidth &&
            box.bottom <= innerHeight &&
            Array.from(document.querySelectorAll('.dc footer .dc-card')).every((other) => {
              const b = other.getBoundingClientRect();
              return (
                b.right <= box.left ||
                b.left >= box.right ||
                b.bottom <= box.top ||
                b.top >= box.bottom
              );
            })
          );
        }),
      );
      await page.screenshot({
        path: folder + '/' + (fallback ? 'gl' : 'gpu') + '-' + width + '.png',
      });
    }
    const released = await read(page, 16);
    assert.equal(released.mouse, 0);
    assert(Math.abs(released.wheel) < 0.05);
    const left = await read(page, 1, -300);
    assert.equal(left.mouse, -first.mouse);
    assert(Math.abs(left.wheel + first.wheel) < 0.05);
    const quick = await read(page, 1, 3);
    assert(quick.mouse <= 0 && Math.abs(quick.mouse) < idle.mouse / 2);
    assert(Math.abs(quick.wheel) < idle.wheel);
    await read(page, 1, 300);
    await page.keyboard.down('a');
    await read(page, 1);
    await page.keyboard.up('a');
    const handoff = await read(page, 1);
    assert.equal(handoff.mouse, 0);
    assert(Math.abs(handoff.wheel) < 0.05);
    await read(page, 1, 300);
    await page.keyboard.press('p');
    assert.equal(await gauge.count(), 0);
    await page.keyboard.press('p');
    assert.equal((await read(page, 2)).mouse, 0);
    // Lift, turn and get back on the gas. Sample the actual HUD through
    // a drag, a pause in hand motion and the exit on the straight.
    await page.mouse.up();
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.mouse.move(640, 360);
    await page.mouse.down();
    await page.keyboard.down('w');
    const entry = await read(page, 90);
    assert(entry.speed >= 62 && entry.speed <= 70);
    await page.keyboard.up('w');
    for (let i = 0; i < 3; i++) {
      await page.mouse.move(640 - (i + 1) * 70, 360);
      await read(page, 1);
    }
    await page.keyboard.down('w');
    const turn = await read(page, 1);
    assert(turn.mouse < 0 && turn.wheel < -1);
    await page.screenshot({ path: folder + '/' + (fallback ? 'gl' : 'gpu') + '-turn.png' });
    const straight = await read(page, 10);
    assert.equal(straight.mouse, 0);
    assert(Math.abs(straight.wheel) < 0.05);
    const exit = await read(page, 20);
    assert(exit.speed > entry.speed + 5);
    await page.keyboard.up('w');
    await page.mouse.up();
    const counts = await page.evaluate(() => window.drawCount);
    assert(fallback ? counts.webgl2 > 0 : counts.webgpu > 0);
    assert.deepEqual(errors, []);
    console.log({ fallback, first, idle, quick, released, entry, turn, straight, exit });
  } finally {
    await page.close();
  }
});
