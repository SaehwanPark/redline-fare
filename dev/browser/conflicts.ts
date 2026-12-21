import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { checkChrome, start } from './quality-run';
import { captureFrame, encodeVideo } from './quality-video';

await checkChrome('conflicts', async (page, url, backend, base) => {
  await start(page, url);
  const rows = [];
  for (let frame = 0; frame < 46; frame++) {
    const r = await page.evaluate(() => {
      window.replayKeys(['', '']);
      return window.readConflict();
    });
    rows.push(r);
    await captureFrame(page, base, frame);
    assert(r.backend.endsWith(backend) && r.peak <= 100);
    assert.equal(r.brakes, r.light ? 4 : 2);
    assert.equal(r.signals, r.blink ? 2 + Number(r.indicator === 'left') : 0);
  }
  if (!process.argv.includes('--stills')) encodeVideo(base, 10);
  writeFileSync(base + '.json', JSON.stringify(rows, null, 2));
  const last = rows.at(-1)!;
  console.log(last);
  assert(last.warning >= 0 && last.move - last.warning >= 180 && last.move - last.warning <= 240);
  assert(last.brake === 420 && rows.some((r) => r.signals === 3));
});
