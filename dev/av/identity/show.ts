import { chromium } from 'playwright';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomInt, createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const folder = process.argv[2];
assert(folder);
const source = join(folder, 'questions');
const items = readdirSync(source).flatMap((dir) =>
  readdirSync(join(source, dir)).map((name) => readFileSync(join(source, dir, name))),
);
assert.equal(items.length, 14);
for (let i = items.length - 1; i > 0; i--) {
  const j = randomInt(i + 1);
  [items[i], items[j]] = [items[j]!, items[i]!];
}
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.setContent(
    '<style>body{margin:0;display:grid;place-items:center;height:100vh;background:#333}</style>',
  );
  const intervals = await page.evaluate(
    async (urls) => {
      const images = urls.map((src) => {
        const im = new Image();
        im.src = src;
        return im;
      });
      await Promise.all(images.map((im) => im.decode()));
      const ticks: number[] = [];
      let start = -Infinity;
      while (ticks.length <= images.length) {
        const t = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
        if (t - start < 3000) continue;
        start = t;
        const image = images[ticks.length];
        ticks.push(t);
        if (image) document.body.replaceChildren(image);
        else document.body.replaceChildren();
      }
      return ticks.slice(1).map((t, i) => t - ticks[i]!);
    },
    items.map((b) => 'data:image/png;base64,' + b.toString('base64')),
  );
  assert(intervals.length === 14 && intervals.every((ms) => ms >= 3000 && ms < 3300));
  writeFileSync(
    join(folder, 'show.json'),
    JSON.stringify(
      items.map((b, i) => [createHash('sha256').update(b).digest('hex'), intervals[i]]),
    ) + '\n',
  );
  console.log('Chrome stills', Math.min(...intervals), Math.max(...intervals));
} finally {
  await browser.close();
}
