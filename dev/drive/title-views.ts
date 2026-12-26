import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { lab, capture } from './lab';
import { inspect, intersect } from './regions';

declare global {
  interface Window {
    titleLight: string;
    titleSeconds: number;
  }
}
const quick = process.argv.includes('--quick');
const site = await lab([
  {
    name: 'title-time',
    enforce: 'pre',
    transform(src, id) {
      if (id.endsWith('/src/main.ts'))
        return src
          .replace("title ? 'evening_rush' :", "title ? (window.titleLight ?? 'evening_rush') :")
          .replace(
            'cityInput.titleTime = title.seconds;',
            'cityInput.titleTime=window.titleSeconds??0; if (title && renderer.lightStage!==timeOfDay) renderer.lightStage=undefined;',
          );
    },
  },
]);
const folder = process.argv.includes('--brand')
  ? '61c/title'
  : process.argv.includes('--trophies')
    ? '59a/title'
    : '55a';
const dir = 'artifacts/drive/' + folder;
const rows = [];
try {
  for (const gl of quick ? [false] : [false, true]) {
    const page = await site.open(gl, false);
    await page.waitForFunction(() => !!window.driveHooks);
    for (const width of quick ? [800] : [800, 1440, 1920]) {
      await page.setViewportSize({
        width,
        height: width === 800 ? 500 : width === 1440 ? 900 : 1080,
      });
      for (const en of [false, true]) {
        await page.locator('.language-picker button').nth(Number(en)).click();
        await page.evaluate(() => document.fonts.ready);
        for (const light of quick ? ['midday'] : ['midday', 'late_night']) {
          await page.evaluate((light) => {
            window.titleLight = light;
            window.titleSeconds = light === 'midday' ? 0 : 21;
          }, light);
          for (const city of [false, true]) {
            if (city) await page.locator('.title-city').click();
            await page
              .locator('.title-content h1 img')
              .evaluate((el) => (el as HTMLImageElement).decode());
            const stem = [
              gl ? 'gl' : 'gpu',
              width,
              en ? 'en' : 'ko',
              light,
              city ? 'city' : 'home',
            ].join('-');
            const items = city
              ? [
                  '.title-routes h2',
                  '.title-license',
                  '.title-drive',
                  '.title-garage',
                  '.title-back',
                ]
              : ['.title-city', '.title-track', '.title-pass', '.title-center'];
            const data = await capture(page, folder, stem, [
              '.language-picker',
              '.title-content h1',
              ...items,
              '.title-links',
              '.title-bottom',
              '.title-trophies',
            ]);
            const brand = en ? "Drive, Let's Drive!" : '운전하자운전';
            assert.equal(await page.title(), brand);
            assert.equal(await page.locator('.title-content h1 img').getAttribute('alt'), brand);
            assert.equal(await page.locator('.title-car').count(), Number(city));
            assert.equal(await page.locator('.title-location').count(), Number(city));
            const { pixels } = inspect(dir, stem);
            const total = pixels();
            assert(total.player > 1000 && data.tick === 0, stem);
            let overlap = 0;
            for (const [index, box] of data.boxes.entries()) {
              assert(box, stem);
              overlap += pixels(box).player;
              for (const other of data.boxes.slice(index + 1))
                assert(
                  other && !intersect(box, other),
                  stem + ' ' + box.query + ' ' + other?.query,
                );
            }
            console.log(stem, total.player, overlap);
            assert(!overlap, stem);
            if (!city)
              assert.equal(new Set(data.boxes.slice(2, 5).map((b) => b!.bottom - b!.top)).size, 1);
            rows.push({ stem, ...data, total, overlap });
            if (city) await page.keyboard.press('Escape');
          }
        }
      }
    }
    await page.close();
  }
  if (!quick) writeFileSync(dir + '/title.json.gz', gzipSync(JSON.stringify(rows)));
} finally {
  await site.close();
}
