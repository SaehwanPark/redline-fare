import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core/simulation';
import { SkillsTest } from '../../src/core/skills-test';
import { CENTER_SEED, skillsLayout } from '../../src/data/skills-course';
import { createInitialProgression } from '../../src/shared/progression';
import { driveSkills } from '../headless/skills-driver';
import { chromeBuild } from './production';
import { useEnglish } from './language';
import { installClock, saveKey } from './keyboard';
import { installDrawCounter, measureDraws } from './draw-calls';

export async function skillsFrames() {
  const sim = await HeadlessSimulation.create({ layout: skillsLayout(), seed: CENTER_SEED });
  try {
    const test = new SkillsTest(sim);
    const { frames } = driveSkills(test);
    assert(test.passed);
    return frames;
  } finally {
    sim.dispose();
  }
}
const frames = await skillsFrames();
mkdirSync('artifacts/browser/center', { recursive: true });
await chromeBuild(async (browser, url, fallback) => {
  for (const en of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const path = 'artifacts/browser/center/' + (fallback ? 'gl' : 'gpu') + (en ? '-en' : '-ko');
    if (en) await useEnglish(page);
    await page.addInitScript(installDrawCounter, fallback);
    await page.addInitScript(installClock, 50);
    const state = createInitialProgression('ff_compact', 875);
    const progress = JSON.stringify({
      ...state,
      ownedVehicleIds: ['ff_compact', 'fr_coupe'],
      upgradesByVehicle: {
        ...state.upgradesByVehicle,
        fr_coupe: { ...state.upgradesByVehicle.fr_coupe, turbo: 1 },
      },
    });
    await page.addInitScript(
      ([key, data]) => {
        if (!localStorage.getItem(key!)) localStorage.setItem(key!, data!);
      },
      [saveKey, progress],
    );
    async function visit(query: string) {
      await page.goto(url + '?center=' + query);
      await page.locator('.dc').waitFor({ state: 'attached' });
    }
    const play = (keys: string[]) => page.evaluate(measureDraws, keys);
    await visit('practice&vehicle=rr_classic');
    await play(['']);
    assert.equal(await page.locator('select').first().locator('option').count(), 2);
    assert.equal(await page.locator('select').first().inputValue(), 'ff_compact');
    await page.screenshot({ path: path + '-practice.png' });
    const selects = page.locator('select');
    for (const [i, value] of ['fr_coupe', 'Sport', 'cobblestone', 'launch'].entries())
      await selects.nth(i).selectOption(value);
    await page.locator('.dc-main').click();
    await page.waitForURL(/subject=launch/);
    await page.locator('.dc').waitFor({ state: 'attached' });
    await play(Array(25).fill('W'));
    await page.keyboard.press('p');
    assert.match(await page.locator('.dc-panel').innerText(), /Sport/);
    await page.keyboard.press('r');
    await play(['W', '']);
    await visit('skills&vehicle=fr_coupe&mode=Sport');
    await play(['']);
    assert.match(await page.locator('.dc-panel').innerText(), /Civic Hatch.*Comfort/);
    await page.keyboard.press('Enter');
    await play(Array(140).fill('W'));
    assert.match(await page.locator('.dc-panel').innerText(), en ? /speed limit/ : /제한 속도/);
    await page.keyboard.press('r');
    await play(['']);
    await page.screenshot({ path: path + '-retry.png' });
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), saveKey), progress);
    if (!en) {
      await visit('skills&skip=1');
      let peak = 0;
      for (let i = 0; i < frames.length; i += 40) {
        peak = Math.max(peak, ...(await play(frames.slice(i, i + 40))));
        if (i === 680) await page.screenshot({ path: path + '-slalom.png' });
      }
      const result = await page.locator('.dc').innerText();
      console.log({ fallback, peak, result });
      assert.match(result, /기능 합격.*100/);
      assert(peak > 0 && peak <= 100);
      const api = await page.evaluate(() => window.drawCount);
      assert(fallback ? api.webgl2 > 0 : api.webgpu > 0);
      await page.screenshot({ path: path + '-result.png' });
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
});
