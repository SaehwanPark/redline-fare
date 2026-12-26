import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { Browser, Page } from 'playwright';
import { previousId } from '../../src/shared/storage-keys';
import { SAVE_KEY } from '../../src/progression-store';
import { SETTINGS_KEY } from '../../src/settings-store';
import { VIEW_KEY } from '../../src/view-store';
import { installClock, frameMs } from '../browser/keyboard';
import { installDrawCounter, measureDraws } from '../browser/draw-calls';
import { archived, installPersonal } from './previous';
import type { Inputs } from './candidate-inputs';

const earlier = JSON.parse(
  gunzipSync(readFileSync('docs/data/drive/61a/saves.json.gz')).toString(),
)[2];
const saved = earlier.storage as Record<string, string>;
const oldProgress = previousId + ':progression:v1';
const oldSettings = previousId + ':settings:v1';
export const personal = archived().filter((r) => r.car === 'ff_compact');

export function previousUser(browser: Browser, url: string, gl: boolean) {
  const state = {
    ...saved,
    [oldSettings]: JSON.stringify({
      ...JSON.parse(saved[oldSettings]!),
      language: gl ? 'en' : 'ko',
    }),
  };
  // The second profile restores career and trophies exclusively from a file.
  if (gl)
    for (const key of Object.keys(state))
      if (key.startsWith(oldProgress) || key.includes(':trophies:')) delete state[key];
  return browser.newContext({
    viewport: { width: 800, height: 500 },
    deviceScaleFactor: 1,
    storageState: {
      cookies: [],
      origins: [
        {
          origin: new URL(url).origin,
          localStorage: Object.entries(state).map(([name, value]) => ({ name, value })),
        },
      ],
    },
  });
}
export async function prepare(page: Page, gl: boolean) {
  page.setDefaultTimeout(18000);
  await page.addInitScript(installDrawCounter, gl);
  await page.addInitScript(installClock, frameMs);
}
export const frames = (page: Page, keys = ['']) => page.evaluate(measureDraws, keys);
export const savedCareer = (page: Page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), SAVE_KEY);
export const preference = (page: Page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), VIEW_KEY);
export const count = async (page: Page, n: number) => {
  await page.locator('.title-trophies').waitFor();
  assert.equal(await page.locator('.title-trophies strong').textContent(), n + '/90');
};
export async function checkOld(page: Page, gl: boolean) {
  const untouched = await page.evaluate(
    (prefix) =>
      Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith(prefix))),
    previousId + ':',
  );
  for (const [k, v] of Object.entries(saved)) {
    if (k === oldSettings) continue;
    const absent = gl && (k.startsWith(oldProgress) || k.includes(':trophies:'));
    assert.equal(untouched[k], absent ? undefined : v, k);
  }
  const settings = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), SETTINGS_KEY);
  assert.equal(settings.language, gl ? 'en' : 'ko');
  assert.equal(settings.waitForFinish, gl);
  return settings;
}

export async function commute(
  page: Page,
  url: string,
  gl: boolean,
  city: Inputs['city'],
  shot: (s: string) => Promise<void>,
) {
  await page.goto(url + '?seed=' + city.seed);
  await count(page, gl ? 0 : 3);
  await frames(page);
  await installPersonal(page, personal);
  if (gl) {
    await page.locator('.title-links button').nth(1).click();
    await page.locator('.backup-menu input[type=file]').setInputFiles({
      name: 'career-1.82.0.json',
      mimeType: 'application/json',
      buffer: Buffer.from(earlier.backup),
    });
    await page.getByRole('button', { name: 'Replace progress', exact: true }).click();
    await page.locator('.backup-menu [role=status]').waitFor();
    await shot('import');
    await page.reload();
    await count(page, 3);
    await frames(page);
  }
  assert.deepEqual(await savedCareer(page), city.issued);
  const controls = page.locator('[name=waitForFinish]');
  await page.locator('.title-links button').first().click();
  assert(!(await controls.isChecked()));
  if (gl) await controls.check();
  await page.keyboard.press('Escape');
  await checkOld(page, gl);
  await page.locator('.title-city').click();
  await page.locator('.title-garage').click();
  await page.locator('.hud-garage-modal').waitFor();
  assert.equal(await page.locator('.hud-vehicle-card.is-owned').count(), 2);
  assert.match(await page.innerText('.hud-vehicle-card.is-active'), /911 Heritage/);
  assert.equal(await page.innerText('.hud-garage-wallet'), '$10');
  await shot('garage');
  await page.keyboard.press('Escape');
  await page.locator('.title-drive').click();
  await page.locator('.hud-call-card').waitFor();
  assert.equal((await preference(page)).mode, 'cockpit');
  console.log('start city', city.seed, city.frames.length);
  let cursor = 0,
    peak = 0;
  const phases = [];
  for (const [phase, index] of Object.entries({
    ...city.milestones,
    settled: city.frames.length,
  })) {
    while (cursor < index) {
      const end = Math.min(index, cursor + 20);
      const calls = await frames(page, city.frames.slice(cursor, end));
      assert(
        calls.every((n) => n > 0 && n <= 100),
        'Draw calls at frame ' + cursor + ': ' + calls,
      );
      peak = Math.max(peak, ...calls);
      cursor = end;
    }
    phases.push({ phase, index, speed: await page.innerText('.hud-speed') });
    console.log(phase, index, peak);
    await shot(phase);
  }
  const trip = city.trips[0]!;
  const progress = await savedCareer(page);
  assert.deepEqual(progress, trip.progression);
  assert.equal(progress.wallet, city.issued.wallet + trip.report.totalPayout);
  assert.equal(progress.completedCalls, city.issued.completedCalls + 1);
  // Returning from a shift via the desktop browser reloads the title.
  await page.reload();
  await count(page, 3);
  await frames(page);
  assert.deepEqual(await savedCareer(page), progress);
  await page.locator('.title-center').click();
  await page.locator('.dc-grid').waitFor();
  await frames(page);
  await page.locator('.dc-grid select').first().selectOption('rr_classic');
  await page.locator('.dc-grid select').last().selectOption('free');
  await page.locator('.dc-panel .dc-main').click();
  await page.locator('.dc-speed').waitFor({ state: 'attached' });
  await frames(page);
  await page.keyboard.press('v');
  await frames(page, Array(40).fill('W'));
  const speed = Number(await page.innerText('.dc-speed > b'));
  assert(speed > 10);
  const practice = (await preference(page)).mode;
  assert.equal(practice, 'chase');
  await shot('practice');
  await frames(page, Array(17).fill('S'));
  const reduced = Number(await page.innerText('.dc-speed > b'));
  assert(reduced < speed);
  await page.keyboard.press('Escape');
  await page.locator('.dc-panel').waitFor();
  await page.locator('.dc-panel .dc-actions button:last-child').click();
  await count(page, 3);
  await frames(page);
  assert.deepEqual(await savedCareer(page), progress);
  console.log('practice', speed, reduced, practice, progress.wallet);
  return { peak, phases, progress, speed, reduced, practice };
}
