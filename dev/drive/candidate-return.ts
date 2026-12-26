import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright';
import { formatTime } from '../../src/shared/circuit/timing';
import { decodeBackup } from '../../src/shared/save-backup';
import { productId } from '../../src/shared/storage-keys';
import { parseTrophySlot, trophyPrefix } from '../../src/trophy-store';
import { verifyPersonal, currentKey } from './previous';
import { personal, count, checkOld, savedCareer, preference } from './candidate-trip';
import type { runRound } from './candidate-round';
import type { Inputs } from './candidate-inputs';

type Round = Awaited<ReturnType<typeof runRound>>;
export async function gallery(
  page: Page,
  race: Round,
  duel: Round,
  shot: (stage: string) => Promise<void>,
) {
  await count(page, 5);
  await page.locator('.title-trophies').click();
  await page.locator('.trophy-case').waitFor();
  assert.equal(await page.locator('[data-pick][data-owned=true]').count(), 5);
  const slots = [];
  for (const item of [race, duel]) {
    const car = item.roster[0]!,
      route = item === race ? 'gp' : item.name;
    const id = route + ':' + car;
    await page.locator('[data-pick="' + car + ':' + route + '"][data-owned=true]').click();
    const detail = await page.innerText('.tc-detail');
    assert(detail.includes(formatTime(item.end.seconds!)));
    const raw = await page.evaluate((k) => localStorage.getItem(k), trophyPrefix + id);
    const t = parseTrophySlot(raw!, id);
    assert(
      t &&
        t.count === 1 &&
        t.firstSeconds === item.end.seconds &&
        t.bestSeconds === item.end.seconds,
    );
    // The text changes before Chrome decodes the selected car's sprite.
    const image = await page.locator('.tc-car .ct-showroom').evaluate(async (el) => {
      const style = getComputedStyle(el);
      const url = /^url\("(.+)"\)$/.exec(style.backgroundImage)?.[1];
      if (!url) throw Error('Missing vehicle artwork');
      const sprite = new Image();
      sprite.src = url;
      await sprite.decode();
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) throw Error('Empty vehicle preview');
      return {
        path: new URL(url).pathname,
        top: style.backgroundPositionY,
        size: [sprite.naturalWidth, sprite.naturalHeight],
        label: el.getAttribute('aria-label'),
      };
    });
    assert.deepEqual(image, {
      path: item === race ? '/circuits/sports.webp' : '/circuits/legends.webp',
      top: item === race ? '50%' : '100%',
      size: [720, 1600],
      label: item === race ? 'Skycrest GT-32' : 'Proto 919 Evolution',
    });
    slots.push({ detail, t, image });
  }
  await shot('case');
  await page.keyboard.press('Escape');
  return slots;
}

// The fixtures hold just two old personal times. Competitive runs must
// neither create new personal laps nor replace these indexed replays.
async function records(page: Page, complete: boolean) {
  const expected = personal.map((row) => currentKey(row.key));
  const actual = await page.evaluate(
    (prefix) =>
      Object.keys(localStorage).filter(
        (k) => k.startsWith(prefix + ':lap:') || k.startsWith(prefix + ':mountain:'),
      ),
    productId,
  );
  assert(actual.every((key) => expected.includes(key)));
  for (const row of personal) await verifyPersonal(page, row, row.key);
  if (!complete) return actual;
  assert.deepEqual(actual.sort(), expected.sort());
  const indexed = await page.evaluate(
    (name) =>
      new Promise<IDBValidKey[]>((resolve, reject) => {
        const req = indexedDB.open(name);
        req.onerror = () => reject(req.error);
        req.onupgradeneeded = () => req.transaction!.abort();
        req.onsuccess = () => {
          const tx = req.result.transaction('laps', 'readonly');
          const keys = tx.objectStore('laps').getAllKeys();
          tx.oncomplete = () => {
            req.result.close();
            resolve(keys.result);
          };
          tx.onabort = () => reject(tx.error);
        };
      }),
    productId + '-replays',
  );
  assert.deepEqual(indexed.sort(), expected);
  return actual;
}

export async function reconnect(
  page: Page,
  url: string,
  gl: boolean,
  city: Inputs['city'],
  race: Round,
  duel: Round,
  shot: (stage: string) => Promise<void>,
) {
  await page.goto(url);
  await count(page, 5);
  const progress = await savedCareer(page);
  assert.deepEqual(progress, city.trips[0]!.progression);
  const settings = await checkOld(page, gl);
  assert.equal((await preference(page)).mode, 'cockpit');
  const slots = await gallery(page, race, duel, (stage) => shot(stage + '-again'));
  const before = await records(page, false);
  await page.locator('.title-links button').nth(1).click();
  const file = page.waitForEvent('download');
  await page.locator('.backup-menu footer .hud-btn-primary').click();
  const download = await file;
  assert(download.suggestedFilename().startsWith(productId + '-'));
  const data = await decodeBackup(readFileSync(await download.path(), 'utf8'));
  assert(data.ok && !data.legacy);
  assert.deepEqual(data.progress, progress);
  assert.equal(data.trophies?.length, 5);
  for (const { t } of slots)
    assert.deepEqual(
      data.trophies?.find((entry) => entry.car === t.car && entry.route === t.route),
      t,
    );
  await page.keyboard.press('Escape');
  const ghosts = [];
  for (const row of personal) {
    const pass = row.id !== 'gp';
    await page.locator(pass ? '.title-pass' : '.title-track').click();
    if (pass) {
      await page.locator('.mp-rule').selectOption('solo');
      await page.locator('.mp-roster button').first().click();
      await page.locator('.mp-car').selectOption(row.car);
    }
    await page.locator(pass ? '.mp-go' : '.ct-go').click();
    const hud = page.locator(pass ? '.mp-ghost' : '.ct-ghost-source');
    await hud
      .filter({
        hasText: pass ? /^(개인 고스트|Ghost) · ON\b/ : /^(개인 최고 고스트|Personal ghost)$/,
      })
      .waitFor();
    const bytes = await verifyPersonal(page, row);
    ghosts.push({ id: row.id, bytes, time: row.record.time });
    await shot('personal-' + row.id);
    await page.goto(url);
    await count(page, 5);
  }
  const after = await records(page, true);
  assert.deepEqual(await savedCareer(page), progress);
  console.log('reconnected', progress.wallet, slots.length, data.trophies?.length, ghosts);
  return { progress, settings, slots, ghosts, before, after, trophies: data.trophies };
}
