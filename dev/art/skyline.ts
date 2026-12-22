import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Page } from 'playwright';
import { preview } from 'vite';
import { graphicsError } from '../browser/graphics-errors';
import { installClock } from '../browser/keyboard';
import { useLicense } from '../browser/licensed';
import { approaches } from '../browser/quay-observer';
import { SETTINGS_KEY } from '../../src/settings-store';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';
import { servedFiles } from './served';
import { zipSite } from './zip-site';
import { streetSubmissions, streetVisibility } from './street-submissions';
import { observeSkylineGL, skylineLayers } from './skyline-probe';

const [folder, ...flags] = process.argv.slice(2);
assert(folder, 'Provide the directory containing the verified ZIP');
const { site, manifest, observe } = zipSite(resolve(folder));
const previous = ['1.36.1', '1.36.2'].includes(manifest.version);
const isolate = flags.includes('--isolate');
if (isolate) assert(['1.38.0', '1.39.0'].includes(manifest.version));
const bindingControl = flags.includes('--binding-control');
assert.equal(previous, flags.includes('--reproduce') || bindingControl);
if (bindingControl) {
  assert.equal(manifest.version, '1.36.1');
  assert(!flags.includes('--reproduce'));
}
const sites = approaches.filter((s) => ['mirror-sky', 'mirror-dusk', 'mirror-span'].includes(s.id));
assert.equal(sites.length, 3);
const out =
  process.env.REDLINE_VIEWS_DIR ??
  join(folder, bindingControl ? 'skyline-control' : isolate ? 'skyline-isolated' : 'skyline');
mkdirSync(out, { recursive: true });
const server = await preview({ build: { outDir: site }, preview: { host: '127.0.0.1', port: 0 } });
const origin = server.resolvedUrls!.local[0]!;
const settings = { ...DEFAULT_SETTINGS, graphics: 'quality' };
const browser = await chromium.launch({ channel: 'chrome' });

async function render(page: Page, approach: (typeof sites)[number], fallback: boolean) {
  const key = approach.id + (fallback ? '-webgl2' : '-webgpu');
  const reproduce = previous && fallback && !bindingControl;
  const collect = servedFiles(page, origin, manifest);
  let warnings = 0;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (
      reproduce &&
      m.type() === 'warning' &&
      /GL_INVALID_OPERATION: glDrawArrays: Vertex shader input type does not match/.test(m.text())
    )
      warnings++;
    else if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
  });
  if (fallback) await page.addInitScript(observeSkylineGL, bindingControl);
  await useLicense(page);
  await page.addInitScript(installClock, 50);
  await page.addInitScript(
    ({ approach, key, settings }) => {
      if (location.protocol === 'http:') localStorage.setItem(key, JSON.stringify(settings));
      window.zipStart = (city) => {
        if (window.stanceCity) return;
        window.stanceCity = city;
        city.sim.teleportToPose(approach.x, approach.z, approach.yaw);
        city.setTimeOfDay(approach.stage);
        city.setAutoCycleTime(false);
      };
    },
    { approach, key: SETTINGS_KEY, settings },
  );
  const stop = await observe(page, origin, true);
  await page.goto(origin);
  await page.locator('.title-drive').evaluate((el: HTMLButtonElement) => el.click());
  await page.locator('.hud-speed').waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => window.replayKeys(['W']));
  assert(await page.evaluate(() => !!window.zipRenderer && !!window.stanceCity));
  await stop();
  let frame = 1;
  const frames = [];
  for (const mark of [12, 48, 71, 90]) {
    while (frame < mark - 1) {
      const n = Math.min(mark - frame - 1, 10);
      await page.evaluate((n) => window.replayKeys(Array(n).fill('W')), n);
      frame += n;
    }
    // Respect the 33 ms DOM update interval on the last input. Waiting
    // after an accelerated replay leaves an earlier speed and map in place.
    await page.waitForTimeout(50);
    await page.evaluate(() => window.replayKeys(['W']));
    frame++;
    await page.waitForTimeout(110);
    if (flags.includes('--layers')) {
      const row = await page.evaluate(streetSubmissions);
      assert.equal(row.tick, mark * 6);
      frames.push({ frame: mark, ...row });
      console.log(key, mark, row.calls, row.layers.map((l) => l.calls).join(','));
      continue;
    }
    const stem = join(out, key + '-' + mark + '-');
    const hud = await page.screenshot({ path: stem + 'hud.png' });
    const street = isolate ? await page.evaluate(streetVisibility, null) : undefined;
    const { png, ...info } = await page.evaluate(skylineLayers);
    if (street) assert(!(await page.evaluate(streetVisibility, street)).some(Boolean));
    assert.equal(info.backend.endsWith('WebGL2'), fallback);
    assert.equal(info.scale, 1);
    assert(info.calls > 0 && info.calls <= 100);
    assert.equal(info.state.tick, mark * 6);
    if (fallback) {
      assert(info.gl && info.gl.submitted > 0);
      assert.equal(info.gl.failed, reproduce ? info.gl.submitted : 0);
      assert.deepEqual(info.gl.errors, reproduce ? [1282] : []);
    }
    const images: Record<string, string> = { hud: createHash('sha256').update(hud).digest('hex') };
    for (const [label, data] of Object.entries(png)) {
      const buffer = Buffer.from(data, 'base64');
      writeFileSync(stem + label + '.png', buffer);
      images[label] = createHash('sha256').update(buffer).digest('hex');
    }
    const displayed = Number(await page.locator('.hud-speed').innerText());
    assert.equal(displayed, Math.round(info.state.speed), key + ' speed at ' + frame);
    frames.push({ frame, ...info, displayed, images, street });
    console.log(key, mark, info.state.tick, info.calls, info.gl?.failed, info.gl?.submitted);
  }
  const responses = await collect();
  assert.deepEqual(errors, []);
  const report = {
    key,
    approach,
    warnings,
    ...(bindingControl ? { bindingControl: true } : {}),
    settings,
    chrome: browser.version(),
    seed: 20261219,
    frames,
    responses,
  };
  if (flags.includes('--layers'))
    writeFileSync(join(out, key + '-layers.json'), JSON.stringify({ ...report, manifest }));
  else writeFileSync(join(out, key + '.json'), JSON.stringify(report));
}
try {
  for (const fallback of bindingControl ? [true] : [false, true]) {
    for (const site of sites) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      try {
        await render(page, site, fallback);
      } finally {
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
  await server.close();
}
