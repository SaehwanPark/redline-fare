import { uncachedNavigations } from '../art/served';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { RoadExam } from '../../src/core/road-exam';
import { skillsFrames } from '../headless/skills-recording';
import { driveRoad } from '../headless/road-driver';
import { chromeBuild } from './production';
import { installClock, saveKey, record } from './keyboard';
import { installDrawCounter, measureDraws } from './draw-calls';
import { useEnglish } from './language';

const skills = await skillsFrames();
const exam = await RoadExam.create();
exam.accept();
const road = driveRoad(exam).frames;
assert(exam.passed);
exam.city.dispose();
const shift = await record(true);
const first = shift.trips[0]!;
const quota = process.argv.includes('--quota');
const dir =
  (process.env.REDLINE_LICENSE_DIR ?? 'artifacts/browser/license') + (quota ? '-quota' : '');
mkdirSync(dir, { recursive: true });

await chromeBuild(async (browser, url, fallback) => {
  for (const en of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    page.setDefaultTimeout(12000);
    const proof = await uncachedNavigations(page, url);
    const errors: string[] = [];
    const path = dir + '/' + (fallback ? 'gl' : 'gpu') + (en ? '-en' : '-ko');
    const full = process.argv.includes('--full') || en === fallback;
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e);
    });
    if (en) await useEnglish(page);
    await page.addInitScript(installClock, 50);
    await page.addInitScript(installDrawCounter, fallback);
    if (quota)
      await page.addInitScript((key) => {
        const write = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) {
          if (k === key) throw new DOMException('Full', 'QuotaExceededError');
          write.call(this, k, v);
        };
      }, saveKey);
    const read = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), saveKey);
    const wait = (selector: string) => page.locator(selector).waitFor({ state: 'attached' });
    const press = (selector: string) =>
      page.locator(selector).evaluate((el: HTMLElement) => el.click());
    let peak = 0;
    async function play(keys: string[]) {
      for (let i = 0; i < keys.length; i += 40)
        peak = Math.max(peak, ...(await page.evaluate(measureDraws, keys.slice(i, i + 40))));
    }
    try {
      await page.goto(url + '?track=mini_city');
      await wait('[data-license=learner]');
      await play(['']);
      assert.equal(await page.locator('.hud-call-card').count(), 0);
      await page.screenshot({ path: path + '-title.png' });
      await press('.title-links button:first-child');
      await wait('#settings-title');
      await page.keyboard.press('p');
      await press('.title-links button:nth-child(2)');
      await wait('#backup-title');
      await page.keyboard.press('p');
      await press('.title-center');
      await wait('.dc-grid');
      await press('.dc-panel .dc-actions button:last-child');
      await wait('[data-license=learner]');
      assert.equal(await read(), null);
      if (proof) await page.waitForLoadState('networkidle');
      await page.goto(url + '?center=road');
      await wait('[data-section=launch]');
      if (proof) await page.waitForLoadState('networkidle');
      await page.goto(url + '?seed=20261219');
      await wait('[data-license=learner]');
      await page.keyboard.press('Enter');
      await wait('.title-drive');
      await page.keyboard.press('Enter');
      await wait('[data-section=launch]');
      if (!full) {
        await play(Array(12).fill('W'));
        await page.keyboard.press('p');
        await wait('.dc-panel');
        await press('.dc-panel .dc-actions button:last-child');
        await wait('[data-license=learner]');
        assert.equal(await read(), null);
        await proof?.();
        continue;
      }
      console.log(path, 'skills');
      await play(skills);
      const result = await page.locator('.dc').innerText();
      assert.match(result, en ? /Skills passed.*S 100/ : /기능 합격.*S 100/);
      if (quota) await wait('[role=alert]');
      else assert.equal((await read()).license, 'skills');
      if (quota || !en) {
        await press('.dc-panel .dc-main');
      } else {
        await page.goto(url + '?seed=20261219');
        await wait('[data-license=skills]');
        await press('.title-city');
        await press('.title-drive');
      }
      await wait('[data-road=offered]');
      await play(['']);
      await page.keyboard.press('f');
      console.log(path, 'road');
      await play(road);
      await wait('.dc-panel h2');
      assert((await page.locator('.dc-panel h1').innerText()).endsWith(' ' + exam.score));
      await play(['']);
      await page.screenshot({ path: path + '-issued.png' });
      if (quota) await wait('[role=alert]');
      else assert.equal((await read()).license, 'issued');
      await press('.dc-panel .dc-main');
      await wait('.hud-call-card');
      assert.equal(await page.locator('.hud-call-card').count(), 1);
      console.log(path, 'first call', (skills.length + road.length) * 0.05);
      const original = await page.locator('.hud-call-card').innerText();
      assert(
        original.includes(first.offer.pickupName) && original.includes(first.offer.dropoffName),
      );
      // Leave the clock stopped during the visit. No shift ticks or RNG draws may leak in.
      await page.keyboard.press('p');
      await press('.pause-links button:first-child');
      await wait('.dc-grid');
      await play(['']);
      await press('.dc-panel .dc-actions button:last-child');
      await wait('.pause-menu');
      await play(['']);
      await page.keyboard.press('p');
      assert.equal(await page.locator('.hud-call-card').innerText(), original);
      await page.screenshot({ path: path + '-offer.png' });
      if (!quota) {
        await play(shift.frames.slice(0, first.frame - 1));
        // Let HUD throttling expire before the settlement tick without adding a physics frame.
        await page.waitForTimeout(45);
        await play([shift.frames[first.frame - 1]!]);
        await wait('.hud-settlement-card');
        assert.deepEqual(await read(), first.progression);
        await page.screenshot({ path: path + '-paid.png' });
        await page.reload();
        await wait('[data-license=issued]');
      } else assert.equal(await read(), null);
      console.log(path, 'peak', peak);
      assert(peak > 0 && peak <= 100);
      if (proof)
        writeFileSync(
          path + '.json',
          JSON.stringify(
            {
              candidate: await proof(),
              chrome: browser.version(),
              fallback,
              en,
              quota,
              full,
              peak,
              errors,
              progression: await read(),
              firstFare: !quota && full ? first.frame : null,
            },
            null,
            2,
          ) + '\n',
        );
    } finally {
      await page.close();
      assert.deepEqual(errors, []);
    }
  }
});
