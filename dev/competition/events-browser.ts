import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { competitionKeys, CompetitionBook } from '../../src/competition-store';
import { SETTINGS_KEY } from '../../src/settings-store';
import { advanceCrown, calendar, newCrown, standings } from '../../src/shared/circuit/championship';
import { rivals } from '../../src/shared/circuit/rivals';
import { formatTime } from '../../src/shared/circuit/timing';
import { uncachedNavigations } from '../art/served';
import { chromeBuild } from '../browser/production';
import { installClock } from '../browser/keyboard';
import { installDrawCounter } from '../browser/draw-calls';
import { installPad } from '../circuit/gamepad';
import { navigatorFor, play, rest, waitFor } from '../legends/browser-input';
import { sourceRevision } from '../headless/revision';
import { cupPad, rivalPad } from './event-pad';

const dir = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/competition/32/events';
mkdirSync(dir, { recursive: true });
const cup = await Promise.all(calendar.map((id) => cupPad(id, 'ff_compact')));
const challenges = await Promise.all(rivals.map((_, i) => rivalPad(i, i === 0 ? 1 : 0)));
await chromeBuild(async (browser, url, fallback) => {
  const backend = fallback ? 'webgl2' : 'webgpu';
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  page.setDefaultTimeout(15000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('request', (r) => {
    if (r.url().includes('/ghosts/')) errors.push(r.url());
  });
  await installPad(page);
  await page.addInitScript(installClock, 50);
  await page.addInitScript(installDrawCounter, fallback);
  const nav = navigatorFor(page, 'analog');
  const shot = (label: string) =>
    page.screenshot({ path: dir + '/' + backend + '-cup-' + label + '.png' });
  const store = () =>
    page.evaluate((keys) => keys.map((k) => localStorage.getItem(k)), competitionKeys);
  const saved = async () => {
    const raw = await store();
    const record = new CompetitionBook(() => ({
      getItem: (k) => raw[competitionKeys.findIndex((key) => key === k)] ?? null,
      setItem: () => assert.fail('read only'),
      removeItem: () => assert.fail('read only'),
    }));
    assert.equal(record.notice, 'saved');
    return record.results;
  };
  const unrelated = () =>
    page.evaluate(() =>
      Object.entries(localStorage)
        .filter(([k]) => !k.startsWith('drive-lets-drive:competition:'))
        .sort(),
    );
  const reopen = async () => {
    const before = await store();
    await page.reload();
    await nav.enter();
    await page.click('.ct-events-link');
    await waitFor(page, '.ct-standings');
    assert.deepEqual(await store(), before);
  };
  try {
    await page.addInitScript(
      ({ key, lang }) => {
        if (!localStorage.getItem(key)) {
          localStorage.setItem(key, JSON.stringify({ language: lang, muted: false }));
          localStorage.setItem('drive-lets-drive:lap:north:sentinel', 'previous');
          localStorage.setItem(
            'drive-lets-drive:circuit:v1',
            JSON.stringify({
              id: 'north',
              car: 'ff_compact',
              mode: 'Comfort',
              parts: { turbo: 2, suspension: 2, brakes: 2, tires: 2 },
            }),
          );
        }
      },
      { key: SETTINGS_KEY, lang: fallback ? 'en' : 'ko' },
    );
    const proof = await uncachedNavigations(page, url);
    await page.goto(url);
    await nav.enter();
    await page.click('.ct-events-link');
    const before = await unrelated();
    const races = [],
      matches = [];
    let crown = newCrown('ff_compact');
    for (const [i, { heat, axes, input, pending }] of cup.entries()) {
      await nav.launch();
      const stats = await play(page, { device: 'analog', axes });
      await waitFor(page, '.ct-cup-score');
      await shot(heat.id);
      const sorted = heat.times
        .map(Number)
        .sort((a, b) => a - b)
        .map((t) => formatTime(t / 120));
      assert.deepEqual(
        await page.locator('.ct-finish tbody td:last-child').allInnerTexts(),
        sorted,
      );
      crown = advanceCrown(crown, heat);
      assert.deepEqual((await saved()).crown, crown);
      const raw = await store();
      await page.setViewportSize({ width: 810, height: 510 });
      await rest(page);
      await page.setViewportSize({ width: 800, height: 500 });
      await rest(page);
      assert.deepEqual(await store(), raw);
      // Leave with a redraw pending. No disposed session may paint over the menu.
      await page.evaluate(() => window.dispatchEvent(new Event('resize')));
      await nav.press(0);
      await waitFor(page, '.ct-standings');
      const scoreboard = await page.innerText('.ct-standings');
      await reopen();
      assert.equal(await page.innerText('.ct-standings'), scoreboard);
      assert.deepEqual((await saved()).crown, crown);
      assert.deepEqual(await unrelated(), before);
      const values = await page.locator('.ct-standings tbody td:last-child').allInnerTexts();
      assert.deepEqual(
        values,
        standings(crown).map((r) => String(r.points)),
      );
      const next = await page.innerText('.ct-event-card h2');
      assert.match(next, [/Südschleife/, /Nordschleife/, /종료|complete/][i]!);
      assert.equal(await page.locator('.ct-crown-car').count(), 0);
      console.log(backend, heat.id, heat.ranks, next, stats.calls);
      races.push({ heat, input, pending, stats, values, next });
    }
    await shot('final');
    await nav.press(15);
    for (const [i, { axes, input, result }] of challenges.entries()) {
      await waitFor(page, '.ct-rival-list');
      assert.equal(await page.locator('.ct-rival-list button:disabled').count(), 4 - i);
      if (!result.leader) await page.click('.ct-leader button:first-child');
      await nav.launch();
      const stats = await play(page, { device: 'analog', axes });
      await waitFor(page, '.ct-result');
      assert.equal(await page.locator('.ct-unlocked').count(), 1);
      const unlocked = await page.innerText('.ct-unlocked');
      await shot('rival-' + i);
      const prior = await saved();
      assert.deepEqual(prior.crown, crown);
      assert.equal(prior.rivals.cleared, i + 1);
      assert.deepEqual(prior.rivals.last[i], result);
      if (i === 0) {
        await nav.retry();
        await play(page, { device: 'analog', axes });
        await waitFor(page, '.ct-result');
        assert.equal(await page.locator('.ct-unlocked').count(), 0);
        assert.deepEqual(await saved(), prior);
      }
      await reopen();
      assert.deepEqual(await saved(), prior);
      assert.deepEqual(await unrelated(), before);
      await nav.press(15);
      matches.push({ input, result, unlocked, stats });
      console.log(backend, i, unlocked, stats.calls);
    }
    await shot('cleared');
    const final = await saved();
    const raw = await store();
    await page.evaluate((keys) => {
      const [a, b] = keys;
      const first = JSON.parse(localStorage.getItem(a)!).sequence;
      const second = JSON.parse(localStorage.getItem(b)!).sequence;
      localStorage.setItem(first > second ? a : b, '{');
    }, competitionKeys);
    await reopen();
    assert.match(await page.innerText('.ct-saving'), /직전|restored/);
    await nav.press(15);
    const recovered = await page.innerText('.ct-tour-title');
    assert.match(recovered, /4\s*\/\s*5/);
    await shot('restored');
    await page.evaluate((keys) => {
      for (const k of keys) localStorage.setItem(k, JSON.stringify({ version: 99 }));
    }, competitionKeys);
    await page.reload();
    await nav.enter();
    await page.click('.ct-events-link');
    await waitFor(page, '.ct-fresh');
    await shot('invalid');
    const bad = await store();
    await page.click('.ct-cancel');
    assert.deepEqual(await store(), bad);
    await page.click('.ct-events-link');
    await page.click('.ct-confirm');
    await waitFor(page, '.ct-crown-car');
    await reopen();
    assert.equal(await page.locator('.ct-saving[role=alert]').count(), 0);
    const fresh = await saved();
    assert.deepEqual(fresh, { crown: null, rivals: { cleared: 0, last: [] } });
    await page.click('.ct-tab-rivals');
    assert.equal(await page.locator('.ct-rival-list button:disabled').count(), 4);
    assert.deepEqual(await unrelated(), before);
    assert.equal(await page.evaluate(() => !!window.drawCount.webgpu), !fallback);
    assert.deepEqual(errors, []);
    writeFileSync(
      dir + '/' + backend + '-tour.json',
      JSON.stringify({
        candidate: await proof?.(),
        revision: sourceRevision(),
        backend,
        chrome: browser.version(),
        races,
        matches,
        final,
        raw,
        recovered,
        fresh,
        errors,
      }),
    );
  } catch (error) {
    await shot('error');
    console.error(errors, await page.innerText('body'));
    throw error;
  } finally {
    await page.close();
  }
});
