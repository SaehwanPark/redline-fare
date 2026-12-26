import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { lab } from './lab';

// Capture an original link preview from the stationary game camera. No
// screenshots or web fonts from other sites are inputs to this graphic.
const folder = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/drive/61c';
mkdirSync(folder, { recursive: true });
const site = await lab([
  {
    name: 'title-still',
    enforce: 'pre',
    transform(src, id) {
      if (id.endsWith('/src/main.ts'))
        return src.replace('cityInput.titleTime = title.seconds;', 'cityInput.titleTime = 0;');
    },
  },
]);
try {
  const page = await site.open(false, false);
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.goto(page.url() + '?seed=71');
  await page.locator('.title-pass').waitFor();
  await page.addStyleTag({
    content: `
    .title-screen > :not(.title-content), .title-content nav {display:none}
    .title-screen {background:linear-gradient(96deg,#071326ed 0%,#071326c2 31%,transparent 70%),linear-gradient(0deg,#0c1a2d99,transparent 32%)}
    .title-screen .title-content {width:540px;margin:0}
    .title-content h1 {width:494px;margin:0 0 17px}
    .title-content::after {content:"DRIVE, LET’S DRIVE!";display:block;margin-left:9px;font:italic 900 42px/1 Figtree;letter-spacing:0.018em;color:#fff9e9}
    .title-content::before {content:"PHILADELPHIA   /   NÜRBURGRING   /   HARUNA";display:block;margin:0 0 28px 13px;color:#9bf6df;letter-spacing:0.114em;font:800 16px/1 Figtree;white-space:pre}
  `,
  });
  await page.locator('h1 img').evaluate((e) => (e as HTMLImageElement).decode());
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForFunction(() => window.driveHooks?.renderer.stats.drawCalls > 0);
  assert.equal(await page.evaluate(() => window.driveHooks.sim.getSnapshot().tick), 0);
  const file = folder + '/drive-card.jpg';
  await page.screenshot({ path: file, quality: 94 });
  console.log(file);
  await page.close();
} finally {
  await site.close();
}
