import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { currentKey } from './previous';
import { lab } from './lab';
import { carName } from '../../src/shared/fleet';

const file = JSON.parse(readFileSync('docs/data/drive/57c/old-events.json', 'utf8')) as {
  version: string;
  records: Record<string, string>;
};
assert.equal(file.version, '1.77.0');
const dir = (process.env.DRIVE_VIEWS_DIR ?? 'artifacts/drive/61b') + '/events';
mkdirSync(dir, { recursive: true });
const site = await lab(),
  rows = [];
try {
  for (const gl of [false, true]) {
    const page = await site.open(gl, gl);
    await page.evaluate((records) => {
      for (const [k, v] of Object.entries(records)) localStorage.setItem(k, v);
    }, file.records);
    for (const tab of ['crown', 'rivals', 'mountain']) {
      await page.reload();
      await page.locator('.title-pass').waitFor();
      await page.keyboard.press(tab === 'mountain' ? 'h' : 'c');
      if (tab === 'mountain') {
        await page.locator('.mp-rule').selectOption('rival');
        await page.locator('.mp-series b').waitFor();
        assert.match(await page.innerText('.mp-series'), /1 – 0/);
        assert.equal(await page.inputValue('.mp-car'), 'gc8');
        assert.equal(await page.inputValue('.mp-opponent'), 'evo6');
        assert.equal(await page.locator('.mp-roster button:disabled').count(), 4);
      } else {
        await page.locator('.ct-events-link').click();
        assert.match(await page.innerText('.ct-event-card h2'), /Südschleife/);
        assert.equal(await page.innerText('.ct-fixed-model'), carName('one'));
        if (tab === 'rivals') {
          await page.locator('.ct-tab-rivals').click();
          assert.equal(await page.locator('.ct-rival-list button:enabled').count(), 2);
          await page.locator('.ct-rival-list button').first().click();
          assert.match(await page.innerText('.ct-event-card'), /승리|win/i);
          assert.equal(await page.innerText('.ct-fixed-model'), carName('ff_compact'));
        }
      }
      await page.screenshot({ path: dir + '/' + tab + '-' + gl + '.jpg' });
      await page.locator(tab === 'mountain' ? '.mp-go' : '.ct-go').click();
      await page.locator(tab === 'crown' ? '.ct-race-clock' : '.ct-duel-clock').waitFor();
      const cars = await page.evaluate(
        (race) =>
          (race ? window.driveRace : window.driveBattle).field.cars.map(
            ({ spec }) => spec.track?.model ?? spec.mountain?.id ?? spec.id,
          ),
        tab === 'crown',
      );
      assert.deepEqual(
        cars,
        tab === 'crown'
          ? ['one', 'one', 'one', 'one']
          : tab === 'rivals'
            ? ['ff_compact', 'ff_compact']
            : ['gc8', 'evo6'],
      );
      const restored = await page.evaluate(
        (keys) => keys.map((k) => localStorage.getItem(k)),
        Object.keys(file.records),
      );
      assert.deepEqual(restored, Object.values(file.records));
      rows.push({ gl, tab, cars });
      console.log(gl, tab, cars.join(','));
    }
    const copies = await page.evaluate(
      (keys) => keys.map((k) => localStorage.getItem(k)),
      Object.keys(file.records).map(currentKey),
    );
    assert.deepEqual(copies, Object.values(file.records));
    await page.close();
  }
  writeFileSync(dir + '/restore.json', JSON.stringify(rows));
} finally {
  await site.close();
}
