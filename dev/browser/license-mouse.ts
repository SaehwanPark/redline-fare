import { candidateRun } from '../art/served';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { SETTINGS_KEY } from '../../src/settings-store';
import { mouseRecording, type MouseFrame } from '../headless/mouse-recording';
import { chromeBuild } from './production';
import { installClock, saveKey } from './keyboard';
import { installDrawCounter } from './draw-calls';

const { skills, road, trip } = await mouseRecording();
const dir = process.env.REDLINE_LICENSE_MOUSE_DIR ?? 'artifacts/browser/license-mouse';
mkdirSync(dir, { recursive: true });
writeFileSync(dir + '/input.json', JSON.stringify({ skills, road, trip }));
await chromeBuild(async (browser, url, fallback) => {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const proof = candidateRun(page, url);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(
    ({ key, language }) =>
      localStorage.setItem(key, JSON.stringify({ scheme: 'mouse_steer', language })),
    { key: SETTINGS_KEY, language: fallback ? 'en' : 'ko' },
  );
  await page.addInitScript(installClock, 50);
  await page.addInitScript(installDrawCounter, fallback);
  const press = (selector: string) =>
    page.locator(selector).evaluate((el: HTMLElement) => el.click());
  const ready = (selector: string) => page.locator(selector).waitFor({ state: 'attached' });
  let peak = 0;
  async function play(frames: MouseFrame[]) {
    await page.locator('#canvas-root canvas').dispatchEvent('mousedown', { buttons: 1, button: 0 });
    for (let i = 0; i < frames.length; i += 40) {
      const draws = await page.evaluate(
        (batch) => {
          const counter = window.drawCount;
          let high = 0;
          for (const { key, dx } of batch) {
            const before = counter.webgpu + counter.webgl2;
            window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, movementX: dx }));
            window.replayKeys([key]);
            const warning = document.querySelector('.dc-tires b');
            if (warning) throw Error('Exam tire warning ' + warning.textContent);
            high = Math.max(high, counter.webgpu + counter.webgl2 - before);
          }
          return high;
        },
        frames.slice(i, i + 40),
      );
      if (i === 0 && frames !== trip.frames) {
        const gauge = page.locator('.dc .hud-steering');
        assert(await gauge.isVisible());
        assert.match(await gauge.innerText(), fallback ? /Wheels/ : /앞바퀴/);
      }
      peak = Math.max(peak, draws);
    }
    // Let the HUD refresh on the release frame after an accelerated recording.
    if (frames === trip.frames) await page.waitForTimeout(55);
    await page.evaluate(() => window.replayKeys(['']));
  }
  try {
    await page.goto(url + '?seed=20261219');
    await ready('[data-license=learner]');
    await press('.title-center');
    await ready('.dc-grid');
    await page.evaluate(() => window.replayKeys(['']));
    assert.match(
      await page.locator('.dc-panel').innerText(),
      fallback ? /drag on the road/ : /도로를 드래그/,
    );
    await page.screenshot({ path: dir + (fallback ? '/gl' : '/gpu') + '-instructions.png' });
    await press('.dc-panel .dc-actions button:last-child');
    await ready('[data-license=learner]');
    await press('.title-city');
    await press('.title-drive');
    await ready('[data-section=launch]');
    await play(skills.frames);
    assert.equal(await page.locator('.hud-steering').count(), 0);
    assert.match(await page.locator('.dc-panel h1').innerText(), new RegExp('S ' + skills.score));
    await press('.dc-panel .dc-main');
    await ready('[data-road=offered]');
    await press('.dc-panel .dc-main');
    await play(road.frames);
    assert.equal(await page.locator('.hud-steering').count(), 0);
    assert.match(await page.locator('.dc-panel h1').innerText(), new RegExp('S ' + road.score));
    const state = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), saveKey);
    assert.equal(state.license, 'issued');
    assert.equal(state.completedCalls, 0);
    await press('.dc-panel .dc-main');
    await ready('.hud-call-card');
    await ready('.hud-steering');
    const card = await page.locator('.hud-call-card').innerText();
    assert(card.includes(trip.offer.pickupName) && card.includes(trip.offer.dropoffName));
    await play(trip.frames);
    const progress = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), saveKey);
    assert.deepEqual(progress, trip.progression);
    await ready('.hud-settlement-card');
    await page.screenshot({ path: dir + (fallback ? '/gl' : '/gpu') + '-paid.png' });
    assert(peak > 0 && peak <= 100);
    const backend = (await page.evaluate(() => window.drawCount)).webgpu > 0 ? 'WebGPU' : 'WebGL2';
    assert.equal(backend, fallback ? 'WebGL2' : 'WebGPU');
    assert.deepEqual(errors, []);
    const result = {
      backend,
      skills: skills.score,
      road: road.score,
      frames: skills.frames.length + road.frames.length,
      trip: trip.frames.length,
      payout: trip.report.totalPayout,
      peak,
    };
    writeFileSync(
      dir + (fallback ? '/gl' : '/gpu') + '.json',
      JSON.stringify(
        { ...result, errors, chrome: browser.version(), candidate: await proof?.() },
        null,
        2,
      ) + '\n',
    );
    console.log(result);
  } finally {
    await page.close();
  }
});
