import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { legends, type Legend } from '../../src/shared/circuit/legends';
import { courses, type CourseId } from '../../src/shared/circuit/setup';
import { formatTime } from '../../src/shared/circuit/timing';
import { SETTINGS_KEY } from '../../src/settings-store';
import { installClock, saveKey } from '../browser/keyboard';
import { installDrawCounter } from '../browser/draw-calls';
import { installPad } from '../circuit/gamepad';
import { devices, type Device } from '../circuit/devices';
import { recordControls } from './inputs';
import { framePeriod, navigatorFor, play, rest } from './browser-input';
import { inspectStored } from './best';
import { observeLaps } from '../circuit/lap-observer';
import { withRelease, auditPage, type Release } from './release-site';

const args = process.argv.slice(2);
const opt = (s: string) => args.find((a) => a.startsWith('--' + s + '='))?.split('=')[1];
const laps = args.includes('--short') ? 1 : 5;

async function race(
  release: Release,
  browser: Browser,
  url: string,
  id: CourseId,
  car: Legend,
  device: Device,
  fallback: boolean,
) {
  const backend = fallback ? 'webgl2' : 'webgpu';
  const name = [car, id, device, backend].join('-');
  const dir = join(release.root, laps === 5 ? 'production-laps' : 'quick-laps');
  const file = join(dir, name + '.json');
  if (args.includes('--resume') && existsSync(file)) {
    const old = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(old.candidate.zip, release.manifest.zip);
    assert.equal(old.candidate.revision, release.manifest.revision);
    assert.equal(old.chrome, browser.version());
    assert(
      old.car === car &&
        old.id === id &&
        old.device === device &&
        old.backend === backend &&
        old.observed.valid === laps,
    );
    return;
  }
  mkdirSync(dir, { recursive: true });
  console.log('Start', name);
  const t = await recordControls({ id, car, device, laps });
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  page.setDefaultTimeout(16000);
  const proof = auditPage(page, url);
  const nav = navigatorFor(page, device);
  const errors = () => page.locator('body').innerText();
  try {
    if (device === 'analog') await installPad(page);
    await page.addInitScript(
      ({ key, mouse }) => {
        localStorage.setItem(
          key,
          JSON.stringify({ scheme: mouse ? 'mouse_steer' : 'keyboard', language: 'en' }),
        );
      },
      { key: SETTINGS_KEY, mouse: device === 'mouse' },
    );
    await page.addInitScript(installClock, framePeriod);
    await page.addInitScript(installDrawCounter, fallback);
    const stop = await release.observe(page, url, false);
    await page.goto(url);
    await nav.enter();
    await nav.choose(t);
    const target = await page.innerText('.ct-reference-heading b');
    await nav.launch();
    await stop();
    assert.equal(
      await page.evaluate(() => (window.drawCount.webgpu ? 'webgpu' : 'webgl2')),
      backend,
    );
    for (let i = 0; i < 60 && (await page.innerText('.ct-ghost-source')) !== target; i++) {
      await page.waitForTimeout(25);
      await rest(page);
    }
    assert(target.includes('Game AI · '));
    assert.equal(await page.innerText('.ct-ghost-source'), target);
    await page.evaluate(observeLaps, t.ticks);
    const stats = await play(page, t);
    const observed = await page.evaluate(() => window.finishLapObservation());
    assert.equal(observed.errors, 0);
    assert.equal(observed.ticks, t.ticks);
    assert.deepEqual(observed.times, t.times);
    assert.equal(observed.valid, laps);
    assert.equal(observed.poses, t.poses);
    assert(observed.ghostTicks > t.ticks * 0.7);
    assert((await page.innerText('.ct-clock')).includes(formatTime(t.best!.time)));
    assert((await page.innerText('.ct-banner')).includes(formatTime(t.times.at(-1)!)));
    const stored = await inspectStored(page, t);
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), saveKey), null);
    const report = {
      ...(await proof()),
      tools: release.tools,
      chrome: browser.version(),
      backend,
      car,
      id,
      device,
      key: t.key,
      input: t.input,
      expectedPoses: t.poses,
      target,
      stats,
      observed,
      stored,
    };
    writeFileSync(file, JSON.stringify(report, null, 2) + '\n');
    console.log('Pass', name, observed.times, stats.calls, stats.seconds);
  } catch (error) {
    console.error(name, (await errors()).slice(-400));
    await page.screenshot({ path: join(dir, name + '-failed.png') });
    throw error;
  } finally {
    await page.close();
  }
}

await withRelease(async (release, browser, url) => {
  let count = 0;
  for (const fallback of [false, true])
    for (const { id } of courses)
      for (const car of legends)
        for (const device of devices) {
          const include = (arg: string, value: string) =>
            !opt(arg) || opt(arg)!.split(',').includes(value);
          if (
            !include('backend', fallback ? 'webgl2' : 'webgpu') ||
            !include('id', id) ||
            !include('car', car) ||
            !include('device', device)
          )
            continue;
          await race(release, browser, url, id, car, device, fallback);
          count++;
        }
  assert(count);
});
