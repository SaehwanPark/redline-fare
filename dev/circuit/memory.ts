import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import type { Page } from 'playwright';
import { installPad } from './gamepad';
import { installClock } from '../browser/keyboard';
import { courses } from '../../src/shared/circuit/setup';

// A fixed window of the already published north replay. Read the tape
// outside Chrome so the measured heap never contains the complete lap.
export async function northWindow(page: Page, url: string) {
  const evidence: {
    conditions: {
      input: string;
      inputSha256: string;
      records: { gpu: { car: string; samples: { drawn: number; hud: string }[] } };
    }[];
  } = JSON.parse(
    gunzipSync(readFileSync('docs/metrics/1.25.0-circuit-controllers.json.gz')).toString(),
  );
  const initial = evidence.conditions.find((c) => c.input === 'north-pad.f64.gz');
  assert(initial);
  const bytes = gunzipSync(readFileSync('docs/metrics/1.25.0-inputs/north-pad.f64.gz'));
  const input = createHash('sha256').update(bytes).digest('hex');
  assert.equal(input, initial.inputSha256);
  const tape = new Float64Array(bytes.buffer, bytes.byteOffset, bytes.length / 8);
  const finish = initial.records.gpu.samples.find((s) => s.drawn === 4920);
  assert(finish && finish.drawn * 3 <= tape.length);
  const end = finish.drawn,
    expected = finish.hud;
  await installPad(page);
  await page.addInitScript(installClock, 25);
  await page.goto(url);
  const wait = (selector: string) =>
    page.waitForFunction((s) => !!document.querySelector(s), selector, { polling: 30 });
  await wait('.title-track');
  await page.evaluate(() => document.querySelector<HTMLButtonElement>('.title-track')!.click());
  await wait('.ct-routes');
  await page.evaluate(
    ({ i, car }) => {
      document.querySelectorAll<HTMLButtonElement>('.ct-routes button')[i]!.click();
      const select = document.querySelector<HTMLSelectElement>('.ct-selects select')!;
      select.value = car;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector<HTMLButtonElement>('.ct-go')!.click();
    },
    { i: courses.findIndex((c) => c.id === 'north'), car: initial.records.gpu.car },
  );
  await wait('.ct-live');
  await page.evaluate(() => window.replayKeys(['', '', '']));
  async function drive(from: number, end: number) {
    for (let i = from; i < end; i += 20) {
      await page.evaluate(
        (axes) => {
          const pad = navigator.getGamepads()[0]!;
          const tick = [''];
          for (let j = 0; j < axes.length; j += 3) {
            Object.assign(pad.axes, { 0: axes[j] });
            for (let k = 1; k <= 2; k++) {
              const value = axes[j + k]!;
              Object.assign(pad.buttons[8 - k]!, { value, pressed: value > 0 });
            }
            window.replayKeys(tick);
          }
        },
        Array.from(tape.subarray(i * 3, Math.min(i + 20, end) * 3)),
      );
    }
  }
  async function check() {
    const hud = await page.evaluate(() => document.querySelector('.ct-clock')!.textContent);
    assert.equal(hud, expected);
    assert.equal(await page.locator('.ct-fault').count(), 0);
    return { input, hud };
  }
  return { drive, check, end };
}
