import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { installDrawCounter, measureDraws } from './draw-calls';
import { installClock } from './keyboard';
import { useLicense } from './licensed';
import { chromeBuild } from './production';

const rows: { hz: number; key: string; backend: string; acceleration: number; speeds: number[] }[] =
  [];
await chromeBuild(async (browser, url, fallback) => {
  for (const hz of [20, 30, 60, 120]) {
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await useLicense(page);
    await page.addInitScript(installDrawCounter, fallback);
    await page.addInitScript(installClock, 1000 / hz);
    // Keep the key down across frames. Only the presentation clock advances.
    async function advance(seconds: number) {
      const keys = Array<string>(Math.round(seconds * hz)).fill('');
      const calls = await page.evaluate(measureDraws, { keys, expectQuiet: true });
      assert(Math.max(...calls) <= 100);
      return Number(await page.locator('.dc-speed > b').textContent());
    }
    async function practice(key: string, surface = 'asphalt') {
      await page.goto(url + '?center=practice&subject=free&surface=' + surface + '&skip=1');
      await page.locator('.dc-speed').waitFor({ state: 'attached' });
      await advance(1);
      await page.keyboard.down(key);
    }
    for (const key of ['w', 'ArrowUp']) {
      await practice(key);
      const launch = await advance(1);
      const entry = await advance(2.4);
      await page.keyboard.down('a');
      const turn = await advance(1.2);
      await page.keyboard.up('a');
      const exit = await advance(0.9);
      await page.keyboard.up(key);
      await page.keyboard.down('Space');
      await page.keyboard.down('s');
      const brake = await advance(1.2);
      await page.keyboard.up('Space');
      await page.keyboard.up('s');

      const stats = await page.locator('.dc-stats b').allTextContents();
      const acceleration = Number.parseFloat(stats[0]!);
      const draws = await page.evaluate(() => window.drawCount);
      assert(fallback ? draws.webgl2 > 0 : draws.webgpu > 0);
      assert(Number.parseInt(stats[2]!, 10) <= 65);
      assert(acceleration > 3 && acceleration <= 3.35 && entry >= 49);
      assert(turn > 45 && exit > turn + 3 && brake < 35);
      // A continuous second straight crosses the former 65–131 km/h warning
      // band. Inspect the HUD on every frame, including both upshifts.
      await practice(key);
      const straight = [await advance(5), await advance(3), await advance(6)] as const;
      await page.keyboard.up(key);
      assert(straight[0] >= 72 && straight[1] >= 100 && straight[2] >= 130);
      const speeds = [launch, entry, turn, exit, brake, ...straight];
      const reference = rows.find((row) => row.hz === hz);
      if (reference) assert.deepEqual(speeds, reference.speeds);
      rows.push({ hz, key, backend: fallback ? 'WebGL2' : 'WebGPU', acceleration, speeds });
    }
    if (hz === 60) {
      for (const [surface, label] of [
        ['cobblestone', /자갈|Cobblestone/],
        ['trolley_rail', /선로|Rails/],
      ] as const) {
        await practice('w', surface);
        const speed = await advance(16);
        await page.keyboard.up('w');
        assert.match(await page.locator('.dc-speed small').innerText(), label);
        assert(speed >= 100);
        console.log(fallback ? 'WebGL2' : 'WebGPU', surface, speed);
      }
    }
    await page.close();
    assert.deepEqual(errors, []);
  }
});
const times = rows.map((row) => row.acceleration);
assert(Math.max(...times) - Math.min(...times) <= 0.01);
// The HUD refreshes at most every 50 ms. Sampled speeds may differ by one refresh.
for (let i = 0; i < rows[0]!.speeds.length; i++) {
  const speeds = rows.map((row) => row.speeds[i]!);
  assert(Math.max(...speeds) - Math.min(...speeds) <= 3);
}
console.table(rows);
mkdirSync('artifacts/browser/center', { recursive: true });
writeFileSync('artifacts/browser/center/pedal.json', JSON.stringify(rows, null, 2) + '\n');
