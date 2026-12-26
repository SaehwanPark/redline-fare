import { pixels } from './forest-pixels';
import { writeFileSync } from 'node:fs';
import { lab } from './lab';
import type {} from './forest-probe';
import assert from 'node:assert/strict';

const gl = process.argv.includes('--gl');
const dir = 'artifacts/mountain/' + (gl ? 'gl-' : '');
const results: Record<string, unknown> = {};
const { page, url, errors, close } = await lab(false, false, 'forest');
page.setDefaultTimeout(16000);
page.on('console', (e) => {
  if (e.type() === 'error' || e.text().includes('validation error')) {
    errors.push(e.text().slice(0, 240));
    console.error(e.text().slice(0, 240));
  }
});
await page.setViewportSize({ width: 1280, height: 720 });
await page.addInitScript((gl) => {
  if (gl) Object.defineProperty(navigator, 'gpu', { value: undefined });
  localStorage.setItem(
    'drive-lets-drive:settings:v1',
    JSON.stringify({ muted: false, mix: { radio: 0, guidance: 0, drive: 0.5, traffic: 0.6 } }),
  );
}, gl);
async function start(night: boolean) {
  await page.goto(url);
  await page.locator('.title-pass').waitFor();
  await page.keyboard.press('h');
  await page.locator('.mp-rule').selectOption('classic');
  if (!night) await page.getByText('업힐', { exact: true }).press('Enter');
  await page.locator('.mp-car').selectOption('gc8');
  await page.locator('.mp-opponent').selectOption('evo6');
  if (night) await page.locator('select').last().selectOption('late_night');
  await page.locator('.mp-go').press('Enter');
  await page.locator('.mp-tip').waitFor();
  await page.keyboard.down('w');
  await page.waitForFunction(() => !document.querySelector('.ct-banner')?.textContent);
  await page.keyboard.up('w');
}
async function shot(name: string) {
  await page.waitForFunction(
    () => window.harunaView.read().frames >= 12 && window.harunaView.read().effects === 4,
  );
  await page.waitForTimeout(260);
  const info = await page.evaluate(() => window.harunaView.read());
  await page.screenshot({ path: dir + name + '.png' });
  results[name] = info;
  assert.equal(info.backend, gl ? 'WebGPU→WebGL2' : 'WebGPU');
  assert(info.guide && info.calls > 0 && info.calls <= 100);
  assert(
    info.voices === 1 &&
      info.effects === 4 &&
      info.all === 15 &&
      info.context === 'running' &&
      info.road > 0 &&
      info.traffic > 0,
  );
  if (name !== 'restart') assert(info.eyes.every((v, i) => Math.abs(v - info.pan[i]!) < 0.05));
  const day = name === 'summit' || name === 'treeline';
  if (day) assert(!info.playerBeam && !info.rivalBeam);
  else assert(info.playerBeam > 0 && info.rivalBeam > 0 && info.front! > 0);
  if (name.startsWith('corner'))
    assert.match(await page.locator('.mp-turn').innerText(), /감속.+35 m/);
  return info;
}
async function pose(name: string, index: number, brake = true, behind = false) {
  await page.evaluate(({ index, brake, behind }) => window.harunaView.place(index, brake, behind), {
    index,
    brake,
    behind,
  });
  const state = await shot(name);
  assert.deepEqual(state.brakes, [brake, brake]);
  assert.equal(state.lit, brake ? 2.8 : 0.28);
  assert.equal(state.pan[1]! > 0, behind);
  return state;
}
try {
  if (!gl && !process.argv.includes('--night')) {
    await start(false);
    await pose('summit', 191);
    await pose('treeline', 503);
  }
  if (!process.argv.includes('--day')) {
    await start(true);
    await pose('ikaho', 2994);
    await pose('corner-off', 2258, false);
    const after = await pose('corner-on', 2258);
    await page.evaluate(() => window.harunaView.switchLayer(true));
    const before = await shot('previous');
    assert.notDeepEqual(before.zone, after.zone);
    assert.equal(before.progress, after.progress);
    await page.evaluate(() => window.harunaView.switchLayer(false));
    await pose('following', 2258, false, true);
    await page.evaluate(() => window.harunaView.beam(false));
    await shot('no-spill');
    results.pixels = pixels(dir);
    if (!gl) {
      await page.evaluate(() => window.harunaView.beam(true));
      const audio = await page.evaluate(() => window.harunaView.effects());
      results.effects = audio;
      console.log('effects', audio);
      assert(
        audio.shifts > 0 &&
          audio.shifts === audio.gears &&
          audio.tyre > 0.001 &&
          audio.cue !== 'quiet' &&
          audio.wall === 1 &&
          audio.impact === 1,
      );
      await page.keyboard.press('r');
      await page.locator('.ct-result').waitFor();
      await page.keyboard.press('r');
      await page.locator('.mp-tip').waitFor();
      await page.evaluate(() => window.harunaView.resume());
      await page.keyboard.down('w');
      await page.waitForFunction(() => !document.querySelector('.ct-banner')?.textContent);
      await page.keyboard.up('w');
      await shot('restart');
      assert(await page.evaluate(() => window.harunaView.sameContext()));
    }
  }
  assert.deepEqual(errors, []);
  writeFileSync(dir + 'forest.json', JSON.stringify(results, null, 2));
  console.log(gl ? 'WebGL2' : 'WebGPU', Object.keys(results).join(' '), 'OK');
} finally {
  await close();
}
