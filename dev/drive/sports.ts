import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { lab, capture } from './lab';
import { courseProbe } from './map-circuit-probe';
import { inspect, intersect } from './regions';
import { sports, carName } from '../../src/shared/fleet';
import { courses } from '../../src/shared/circuit/setup';

const site = await lab([courseProbe]),
  dir = 'artifacts/drive/57a';
mkdirSync(dir, { recursive: true });
const rows = [];
const quick = process.argv.includes('--quick');
const samples = new Map<string, string>();
try {
  for (let i = 0; i < (quick ? 1 : 15); i++) {
    const gl = i % 2 === 1,
      en = i % 4 < 2,
      night = i % 2 === Math.floor(i / 2) % 2;
    const car = sports[i % 5]!,
      route = i % 3,
      id = courses[route]!.id;
    const width = [800, 1440, 1920][Math.floor(i / 4) % 3]!;
    const page = await site.open(gl, en, width);
    const stem = id + '-' + car;
    await page.keyboard.press('c');
    const choice = page.locator('.ct-roster button').filter({ hasText: /Sports|스포츠/ });
    assert.equal(
      await page.evaluate(() =>
        performance.getEntriesByType('resource').some((e) => e.name.endsWith('/sports.webp')),
      ),
      false,
    );
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/sports.webp') && r.ok()),
      choice.click(),
    ]);
    const list = page.locator('select:has(option[value=gc8])').first();
    assert.equal(await list.locator('option').count(), 5);
    await list.selectOption(car);
    await page.locator('.ct-routes button').nth(route).click();
    await page.locator('.guide-mode').selectOption('detail');
    if (night)
      await page.locator('select:has(option[value=late_night])').selectOption('late_night');
    const source = page.locator('.ct-reference');
    assert.match(await source.innerText(), /AI 기록 없음|No AI lap/);
    assert.equal(await source.locator('button').count(), 2);
    assert.equal(await page.locator('.ct-sport-car').getAttribute('aria-label'), carName(car));
    await page.locator('.ct-reference button').first().click();
    await page.keyboard.press('g');
    assert.equal(await source.locator('button').last().getAttribute('aria-pressed'), 'true');
    await page.screenshot({ path: dir + '/' + stem + '-menu.jpg' });
    const fits = await page
      .locator('.ct-menu')
      .evaluate((el) => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight]);
    assert(
      fits.every((n) => n <= 1),
      JSON.stringify({ fits, stem }),
    );
    await page.locator('.ct-go').click();
    await page.locator('.ct-live').waitFor();
    const saved = await page.evaluate(() => {
      const { clock, pilot, replay, key } = window.courseProbe;
      const { sim } = window.driveHooks,
        state = sim.getSnapshot();
      const field = [{ spec: sim.getPreset(), loc: clock.loc, state }];
      while (!clock.valid && state.tick < 130000) {
        window.driveStep(pilot.drive(field, 0));
        if (clock.fault || clock.lastFault)
          throw Error([clock.fault, clock.lastFault, state.tick].join());
      }
      if (!clock.valid || !replay?.lap || !localStorage.getItem(key)) throw Error('missing lap');
      return { time: clock.last, ticks: clock.lastTick, key, car: sim.getPreset().mountain!.id };
    });
    assert.equal(saved.car, car);
    assert(saved.key.includes(':5:sports:' + car + ':1:Sport:'));
    await page.waitForFunction(() => window.courseProbe.replay!.backedUp === true);
    await page.reload();
    await page.locator('.title-pass').waitFor();
    await page.keyboard.press('c');
    assert.equal(await list.inputValue(), car);
    await page.locator('.ct-go').click();
    await page.locator('.ct-live').waitFor();
    const playback = await page.evaluate(() => {
      const { clock, pilot, replay, key } = window.courseProbe;
      if (!replay?.available || !clock.best) throw Error('missing best');
      const { sim, renderer } = window.driveHooks,
        state = sim.getSnapshot();
      const field = [{ spec: sim.getPreset(), loc: clock.loc, state }];
      while ((!clock.lap || clock.elapsed < 2) && state.tick < 4000)
        window.driveStep(pilot.drive(field, 0));
      renderer.resetVisuals(state);
      return { time: replay.lap?.time, key, elapsed: replay.elapsed };
    });
    assert(playback.key === saved.key && playback.time === saved.time && playback.elapsed >= 2);
    if (i % 4 > 1) await page.keyboard.press('v');
    await page.waitForTimeout(220);
    const shot = await capture(page, '57a', stem, [
      '.ct-clock',
      '.drive-meter',
      '.route-map',
      '.corner-call',
    ]);
    assert.equal(shot.hood, i % 4 > 1);
    const { pixels } = inspect(dir, stem);
    for (const a of shot.boxes)
      if (a) {
        assert.equal(pixels(a).player, 0, JSON.stringify(a));
        for (const b of shot.boxes)
          if (b && b !== a) assert(!intersect(a, b), stem + ' ' + a.query + ' ' + b.query);
      }
    if (i < 5) {
      await page.reload();
      await page.locator('.title-pass').waitFor();
      await page.keyboard.press('c');
      await page.locator('.ct-setup > .ct-choice button').last().click();
      await page.locator('.ct-go').click();
      await page.locator('.ct-live').waitFor();
      const result = await page.evaluate(() => {
        const { clock, pilot, practice, replay, key } = window.courseProbe;
        if (!practice || replay) throw Error('practice mode');
        const { sim } = window.driveHooks,
          state = sim.getSnapshot();
        const field = [{ spec: sim.getPreset(), loc: clock.loc, state }];
        while (!practice.done && state.tick < 120000) window.driveStep(pilot.drive(field, 0));
        return {
          car: sim.getPreset().mountain!.id,
          done: practice.done,
          fault: practice.fault,
          record: JSON.parse(localStorage.getItem(key)!).time,
        };
      });
      assert(
        result.done && !result.fault && result.car === car && result.record === saved.time,
        JSON.stringify(result),
      );
    }
    rows.push({ stem, ...saved, backend: shot.backend, night, width, en, hood: shot.hood });
    console.log(stem, shot.backend, saved.ticks, saved.time.toFixed(3), shot.calls);
    await page.close();
  }
  if (!quick)
    for (const width of [800, 1440, 1920])
      for (const gl of [false, true])
        for (const night of [false, true]) {
          const page = await site.open(gl, gl, width);
          await page.keyboard.press('c');
          await page.locator('select:has(option[value=gc8])').first().selectOption('nsx');
          if (night)
            await page.locator('select:has(option[value=late_night])').selectOption('late_night');
          await page.locator('.ct-go').click();
          await page.locator('.ct-live').waitFor();
          const pos = await page.evaluate(() => {
            const { clock, pilot } = window.courseProbe;
            const { sim, renderer } = window.driveHooks,
              state = sim.getSnapshot();
            const field = [{ spec: sim.getPreset(), loc: clock.loc, state }];
            while (state.tick < 1100) window.driveStep(pilot.drive(field, 0));
            renderer.resetVisuals(state);
            return JSON.stringify([state.tick, state.position, state.speedMs, clock.loc.s]);
          });
          const key = 'gp';
          if (!samples.has(key)) samples.set(key, pos);
          assert.equal(pos, samples.get(key));
          for (const hood of [false, true]) {
            if (hood) await page.keyboard.press('v');
            await page.waitForTimeout(240);
            const stem = [
              'panel',
              hood ? 'hood' : 'chase',
              gl ? 'gl' : 'gpu',
              night ? 'night' : 'day',
              width,
            ].join('-');
            const data = await capture(page, '57a', stem, [
              '.ct-clock',
              '.drive-meter',
              '.route-map',
              '.corner-call',
            ]);
            const { pixels } = inspect(dir, stem);
            assert.equal(data.hood, hood);
            for (const box of data.boxes)
              if (box) {
                assert.equal(pixels(box).player, 0);
                for (const b of data.boxes)
                  if (b && b !== box)
                    assert(!intersect(box, b), stem + ' ' + box.query + ' ' + b.query);
              }
          }
          await page.close();
        }
  if (!quick) writeFileSync(dir + '/laps.json', JSON.stringify(rows));
} finally {
  await site.close();
}
