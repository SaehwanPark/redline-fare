import { chromium, type Browser } from 'playwright';
import { preview } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { candidateRun } from '../art/served';
import { graphicsError } from '../browser/graphics-errors';
import { installClock, saveKey } from '../browser/keyboard';
import { installDrawCounter } from '../browser/draw-calls';
import { useLicense } from '../browser/licensed';
import { installPad } from '../circuit/gamepad';
import { sourceRevision } from '../headless/revision';
import { inspectStored } from './best';
import { SETTINGS_KEY } from '../../src/settings-store';
import { formatTime } from '../../src/shared/circuit/timing';
import { medal } from '../../src/shared/circuit/challenge';
import { referenceFor } from '../../src/data/circuit-references';
import { records, legends, type Legend } from '../../src/shared/circuit/legends';
import { courses, parseSetup, type CourseId } from '../../src/shared/circuit/setup';
import index from '../../src/data/generated/circuit-index.json';
import { devices, type Device } from '../circuit/devices';
import { recordControls } from './inputs';
import { framePeriod, navigatorFor, play, rest, waitFor } from './browser-input';

const args = process.argv.slice(2);
const opt = (s: string) => args.find((a) => a.startsWith('--' + s + '='))?.split('=')[1];
const root = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/legends/menu';
mkdirSync(root, { recursive: true });
const revision = sourceRevision();

async function check(
  browser: Browser,
  url: string,
  fallback: boolean,
  en: boolean,
  id: CourseId,
  car: Legend,
  device: Device,
) {
  const backend = fallback ? 'webgl2' : 'webgpu',
    language = en ? 'en' : 'ko';
  const name = [backend, language, id, car, device].join('-'),
    prefix = root + '/' + name;
  console.log('Preparing', name);
  const run = { id, car, device, laps: 1 };
  const practice = id === 'north' ? 1 : 0;
  const drill = await recordControls({ ...run, practice });
  const t = await recordControls(run);
  const map = index[id];
  const ref = referenceFor(parseSetup({ group: 'legends', legend: car, id }), map.version)!;
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const proof = candidateRun(page, url);
  const errors: string[] = [],
    requests: string[] = [];
  const nav = navigatorFor(page, device);
  const shot = (suffix: string) => page.screenshot({ path: prefix + '-' + suffix + '.png' });
  const career = () =>
    page.evaluate(
      (k) => [localStorage.getItem(k), localStorage.getItem('drive-lets-drive:settings:v1')],
      saveKey,
    );
  const laps = () =>
    page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith('drive-lets-drive:lap:')),
    );
  const open = async () => {
    await page.goto(url);
    await nav.enter();
  };
  page.setDefaultTimeout(14000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
  });
  page.on('request', (r) => {
    if (r.url().includes('/ghosts/')) requests.push(r.url().split('/').at(-1)!);
  });
  try {
    if (device === 'analog') await installPad(page);
    if (en) await useLicense(page);
    await page.addInitScript(
      ({ key, language, device }) => {
        if (!localStorage.getItem(key))
          localStorage.setItem(
            key,
            JSON.stringify({
              language,
              scheme: device === 'mouse' ? 'mouse_steer' : 'keyboard',
              assists: { response: 125, stability: 75, countersteer: 55 },
            }),
          );
      },
      { key: SETTINGS_KEY, device, language },
    );
    await page.addInitScript(installDrawCounter, fallback);
    await page.addInitScript(installClock, framePeriod);
    await open();
    const before = await career();
    assert.equal(await page.locator('.ct-part').count(), 4);
    await nav.choose(t, practice);
    await shot('practice');
    await nav.launch();
    assert(!(await page.locator('.ct-ghost,.ct-historic,.ct-medals').count()));
    assert.equal(
      await page.evaluate(() => (window.drawCount.webgpu ? 'webgpu' : 'webgl2')),
      backend,
    );
    const drills = [];
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) await nav.retry();
      const stats = await play(page, drill);
      await waitFor(page, '.ct-result');
      const time = await page.textContent('.ct-result h2');
      assert(
        time?.includes(formatTime(drill.section!.elapsed)),
        JSON.stringify({ time, expected: drill.section }),
      );
      assert(!(await page.locator('.ct-result p.ct-loss').count()));
      drills.push({ time, ...stats });
    }
    await shot('retry');
    assert.deepEqual(requests, []);
    assert.deepEqual(await laps(), []);
    console.log('Sections', name, drills);
    await nav.attack();
    const reference = formatTime(ref.time);
    for (let i = 0; i < 30; i++) {
      if ((await page.textContent('.ct-ghost-source'))?.includes(reference)) break;
      await rest(page);
      await page.waitForTimeout(25);
    }
    const source = await page.innerText('.ct-ghost-source');
    assert(source.includes(reference) && source.includes(en ? 'Game AI' : '게임 AI'), source);
    assert.deepEqual(requests, [ref.file]);
    assert.deepEqual(await laps(), []);
    assert.equal(await page.locator('.ct-historic').count(), Number(id === 'north'));
    await shot('start');
    const stats = await play(page, t);
    const clock = await page.innerText('.ct-clock');
    const banner = await page.innerText('.ct-banner');
    assert(
      clock.includes(formatTime(t.best!.time)) && banner.includes(formatTime(t.best!.time)),
      JSON.stringify({ clock, banner, expected: t.best!.time }),
    );
    const award = id === 'north' ? medal(car, t.best!.time, true) : null;
    if (id === 'north') {
      assert(clock.includes(formatTime(records[car])));
      assert(banner.includes(award ?? (en ? 'No medal' : '미획득')));
    } else assert(!(await page.locator('.ct-award,.ct-historic').count()));
    await shot('finish');
    const stored = await inspectStored(page, t);
    assert.deepEqual(await laps(), [t.key]);
    await nav.ghost();
    assert.equal(await page.getAttribute('.ct-ghost', 'aria-pressed'), 'false');
    await nav.ghost();
    assert.equal(
      await page.innerText('.ct-ghost-source'),
      en ? 'Personal ghost' : '개인 최고 고스트',
    );
    await nav.ghost();
    assert.equal(await page.innerText('.ct-ghost-source'), source);
    await nav.pause();
    await shot('paused');
    assert(
      await page.evaluate(() => {
        const el = document.querySelector('.ct-stop section')!;
        return el.scrollHeight <= el.clientHeight + 1;
      }),
    );
    await nav.leave();
    await shot('best');
    await open();
    assert.equal(await page.locator('.ct-selects select').first().inputValue(), car);
    const menu = await page.innerText('.ct-measures');
    assert(menu.includes(formatTime(stored.time)));
    assert.equal(await page.locator('.ct-medals').count(), Number(id === 'north'));
    if (award) assert((await page.innerText('.ct-medals [aria-current=true]')).includes(award));
    await nav.launch();
    await nav.ghost();
    await nav.ghost();
    assert.equal(
      await page.innerText('.ct-ghost-source'),
      en ? 'Personal ghost' : '개인 최고 고스트',
    );
    // Recovery invalidates the attempt, never the existing personal record.
    if (device === 'analog') await nav.press(3);
    else if (device === 'keyboard') await page.keyboard.press('r');
    else await page.click('.ct-buttons>button:nth-last-child(2)');
    await rest(page);
    const invalid = await page.innerText('.ct-banner .ct-fault');
    assert(invalid.includes(en ? 'Invalid lap' : '무효 랩'));
    assert.equal(await page.locator('.ct-banner .ct-award').count(), 0);
    assert.deepEqual(await inspectStored(page, t), stored);
    await nav.pause();
    await nav.leave();
    assert.deepEqual(await career(), before);
    assert.deepEqual(errors, []);
    const report = {
      revision,
      candidate: await proof?.(),
      chrome: browser.version(),
      backend,
      language,
      licensed: !!before[0],
      id,
      car,
      device,
      practice,
      drills,
      section: drill.section,
      sectionInput: drill.input,
      key: t.key,
      ticks: t.ticks,
      input: t.input,
      poses: t.poses,
      stats,
      stored,
      ref,
      source,
      clock,
      banner,
      invalid,
      menu,
      award,
      requests,
      errors,
    };
    writeFileSync(prefix + '.json', JSON.stringify(report, null, 2) + '\n');
    console.log('OK', name, stats, stored.time, award);
  } catch (e) {
    console.error(name, errors, (await page.locator('body').innerText()).slice(-500));
    await shot('failure');
    throw e;
  } finally {
    await page.close();
  }
}

const server = await preview({
  build: { outDir: process.env.DRIVE_BUILD_DIR ?? 'dist' },
  preview: { host: '127.0.0.1', port: 4215 },
});
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const url = server.resolvedUrls!.local[0]!;
  let n = 0;
  for (const [i, fallback] of [false, true].entries())
    for (const [j, en] of [false, true].entries())
      for (const [k, device] of devices.entries()) {
        const id = courses[(2 * i + j + k) % 3]!.id,
          car = legends[(6 * i + 3 * j + k) % 5]!;
        const row = n++;
        if (opt('row') !== undefined && !opt('row')!.split(',').includes(String(row))) continue;
        await check(browser, url, fallback, en, id, car, device);
      }
} finally {
  await browser.close();
  await server.close();
}
