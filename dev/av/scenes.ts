import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { Page } from 'playwright';
import type { Inputs } from '../drive/candidate-inputs';
import { choosePass } from '../drive/candidate-round';
import { chooseGrid } from '../drive/mixed-fields';
import { SAVE_KEY } from '../../src/progression-store';
import { SETTINGS_KEY } from '../../src/settings-store';
import { VIEW_KEY } from '../../src/view-store';
import { installClock } from '../browser/keyboard';
import { recordPage } from '../duel/recorder';
import { observeContest } from '../duel/watch';
import { zipSite } from '../art/zip-site';
import { build, folder, hash } from '../mountain/site';
import { installDrawCounter } from '../browser/draw-calls';

export const archive = 'docs/data/av/63a';
export const read = (path: string) => gunzipSync(readFileSync(path + '.gz'));
export const reference: Inputs = JSON.parse(read('docs/data/drive/62a/inputs.json').toString());
export const clips = [
  { id: 'city', start: 7740, light: 'midday' },
  { id: 'gp', start: 2220, light: 'late_night' },
  { id: 'north', start: 6720, light: 'midday' },
  { id: 'south', start: 300, light: 'evening_rush' },
  { id: 'down', start: 420, light: 'late_night' },
  { id: 'practice', start: 0, light: 'midday' },
  { id: 'up', start: 1920, light: 'morning_rush' },
] as const;
export type Clip = (typeof clips)[number];
export const frames = 240;
export function controls(clip: Clip) {
  const { id, start } = clip;
  const ticks = start + frames * 2;
  const seed = id === 'city' || id === 'practice' ? reference.city.seed : 71;
  const keys =
    id === 'city'
      ? reference.city.frames.slice(0, ticks / 6)
      : id === 'practice'
        ? Array.from({ length: ticks / 6 }, (_, i) => (i < 10 ? '' : i < 66 ? 'W' : 'S'))
        : [];
  const data = keys.length ? Buffer.from(JSON.stringify(keys)) : read(archive + '/' + id + '.f64');
  assert(keys.length ? keys.length * 6 === ticks : data.length >= ticks * 24);
  return {
    id,
    start,
    seed,
    keys,
    axes: keys.length ? '' : data.toString('base64'),
    digest: hash(data),
  };
}
export async function enter(page: Page, url: string, clip: Clip, gl: boolean) {
  const { id, light, start } = clip;
  const input = controls(clip);
  const city = id === 'city',
    practice = id === 'practice',
    duel = id === 'up' || id === 'down';
  const detach = city
    ? await zipSite(folder).observe(page, url, true)
    : await observeContest(page, url, build);
  await page.addInitScript(installClock, 1000 / 60);
  await page.addInitScript(installDrawCounter, gl);
  await recordPage(page, start / 2 + frames, false);
  await page.addInitScript(
    ({ save, settings, view, issued }) => {
      if (location.protocol !== 'http:') return;
      localStorage.setItem(save, JSON.stringify(issued));
      localStorage.setItem(
        settings,
        JSON.stringify({ language: 'ko', graphics: 'quality', muted: false, mix: { radio: 0 } }),
      );
      localStorage.setItem(view, JSON.stringify({ mode: 'chase' }));
      window.zipStart = (city) => {
        window.avCity = city;
      };
      // Put the wall clock just beyond the replay epoch. The first zero-time
      // presentation cannot inject any input while a course loads.
      const now = performance.now.bind(performance);
      performance.now = () => 100000 + now();
    },
    { save: SAVE_KEY, settings: SETTINGS_KEY, view: VIEW_KEY, issued: reference.city.issued },
  );
  await page.goto(url + '?seed=' + input.seed);
  await page.locator('.title-city').waitFor();
  await page.evaluate(() => window.replayKeys([''], 0));
  if (city) {
    await page.locator('.title-city').click();
    await page.locator('.title-drive').click();
    await page.locator('.hud-call-card').waitFor();
  } else if (practice) {
    await page.locator('.title-center').click();
    assert.equal(await page.locator('.dc-grid select').first().inputValue(), 'rr_classic');
    assert.equal(await page.locator('.dc-grid select').last().inputValue(), 'free');
    await page.locator('.dc-panel .dc-main').click();
    await page.locator('.dc-speed').waitFor({ state: 'attached' });
  } else {
    await page.locator(duel ? '.title-pass' : '.title-track').click();
    if (duel) await choosePass(page, id === 'up');
    else {
      await chooseGrid(page, 'mix-' + id + (id === 'gp' ? '-8' : '-2'));
      if (id !== 'gp') await page.locator('#entry-1').selectOption('ff_compact');
      await page.locator('.ct-grid-laps button').first().click();
    }
    await page.locator('select:has(option[value=late_night])').selectOption(light);
    await page.locator(duel ? '.mp-go' : '.ct-go').click();
    await page.locator(duel ? '.ct-duel-clock' : '.ct-race-clock').waitFor();
  }
  if (!city) await page.keyboard.press('w');
  await page.evaluate(() => window.replayKeys([''], 0));
  await page.evaluate(() => document.fonts.ready);
  await detach();
  return input;
}
