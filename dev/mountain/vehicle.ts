import assert from 'node:assert/strict';
import { lab } from './lab';
import type {} from './vehicle-probe';
import { fleet as mountainOrder } from '../../src/shared/fleet';
import { mountainModels, mountainPreset } from '../../src/shared/mountain-cars';

declare global {
  interface Window {
    sampleEngine: () => { state: AudioContextState; rms: number; rates: number[] };
  }
}
const ids = process.argv.slice(2).map((x) => {
  const id = mountainModels.find((model) => model === x);
  if (!id) throw Error('Unknown vehicle ' + x);
  return id;
});
assert(ids.length);
const { page, errors, url, close } = await lab(false, true);
try {
  page.setDefaultTimeout(18000);
  await page.addInitScript(() => {
    localStorage.setItem(
      'drive-lets-drive:settings:v1',
      JSON.stringify({ muted: false, mix: { radio: 0, traffic: 0, guidance: 0 } }),
    );
    const Base = window.AudioContext;
    // Observe the real game mixer and existing one-second engine buffers.
    window.AudioContext = class extends Base {
      sources: AudioBufferSourceNode[] = [];
      constructor(opts?: AudioContextOptions) {
        super(opts);
        const monitor = this.createAnalyser();
        const samples = new Float32Array(monitor.fftSize);
        const make = this.createDynamicsCompressor.bind(this);
        this.createDynamicsCompressor = () => {
          const comp = make();
          comp.connect(monitor);
          return comp;
        };
        window.sampleEngine = () => {
          monitor.getFloatTimeDomainData(samples);
          const rms = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
          const rates = this.sources
            .filter((x) => x.loop && x.buffer?.sampleRate === 24000 && x.buffer.length === 24000)
            // The traffic layer shares one buffer across all voices.
            .filter((x, _, all) => all.filter((y) => y.buffer === x.buffer).length === 1)
            .map((x) => x.playbackRate.value);
          return { state: this.state, rms, rates };
        };
      }
      override createBufferSource() {
        const source = super.createBufferSource();
        this.sources.push(source);
        return source;
      }
    };
  });
  await page.goto(url);
  await page.locator('.title-pass').waitFor();
  await page.keyboard.press('h');
  await page.locator('.mp-car').waitFor();
  assert.equal(await page.locator('.mp-car option').count(), mountainOrder.length);
  if (ids.includes('nsx')) {
    assert.equal(mountainOrder.length, 18);
    const choice = page.locator('.mp-car');
    for (const id of mountainOrder) {
      await choice.selectOption(id);
      assert.equal(await choice.inputValue(), id);
      assert.equal(await choice.locator('option:checked').textContent(), mountainPreset(id).name);
    }
  }
  for (const id of ids) {
    const spec = mountainPreset(id).mountain!;
    await page.locator('.mp-car').selectOption(id);
    await page.locator('.mp-go').press('Enter');
    await page.locator('.mp-tip').waitFor();
    await page.keyboard.down('w');
    await page.waitForFunction(
      () => window.carView().s > -35 && !!window.carView().guide && !!window.sampleEngine,
    );
    const read = () =>
      page.evaluate(() => ({
        view: window.carView(),
        sound: window.sampleEngine(),
        hud: document.querySelector('.mp-speed')?.textContent,
      }));
    const accel = await read();
    await page.screenshot({ path: 'artifacts/mountain/' + id + '.png' });
    assert(accel.view.gear >= 2);
    await page.keyboard.up('w');
    await page.keyboard.down('s');
    await page.waitForFunction((t) => window.carView().tick > t + 74, accel.view.tick);
    const decel = await read();
    await page.keyboard.up('s');
    for (const { view: v, sound: a, hud } of [accel, decel]) {
      const hz = a.rates[2]! * 156,
        expected = (v.rpm * spec.cylinders) / 120;
      const offset = Math.max(
        ...v.mounts.map((m) => Math.max(Math.abs(m.ground), Math.abs(m.x), Math.abs(m.z))),
      );
      console.log(
        id,
        v.tick,
        v.gear,
        Math.round(v.rpm),
        v.load.toFixed(2),
        hz.toFixed(1),
        expected.toFixed(1),
        a.rms.toFixed(4),
        offset.toFixed(5),
        v.guide,
        v.calls,
      );
      assert.equal(v.id, id);
      assert(v.body >= 7 && v.wheels === 4 && offset < 0.013 && v.calls > 0 && v.calls <= 100);
      assert(accel.view.guide && hud?.toLowerCase().includes('rpm') && hud.includes('km/h'));
      assert(
        a.state === 'running' &&
          a.rms > 0.0001 &&
          a.rates.length === 4 &&
          Math.abs(hz / expected - 1) < 0.14,
      );
    }
    assert(accel.view.load > 0.5 && decel.view.load < 0.1 && decel.view.gear >= 2);
    await page.keyboard.press('Escape');
    await page.getByText('산길 메뉴').press('Enter');
    await page.locator('.mp-go').waitFor();
    await page.waitForFunction(() => window.sampleEngine().state === 'closed');
    assert.equal(await page.locator('.mp-car').inputValue(), id);
    console.log(id, 'menu returned, audio context closed');
  }
  assert.deepEqual(errors, []);
} finally {
  await close();
}
