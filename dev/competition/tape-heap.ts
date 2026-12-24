// Measure the observer's input expansion separately. No game is loaded in
// these pages, no graphics API is needed, and no samples go into frame times.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { releaseSite } from '../legends/release-site';
import { competitionTape, type CompetitionTape } from './release-tape';

type Memory = Performance & { memory: { usedJSHeapSize: number } };

// Match the two large buffers and the base64 conversion in observeContest.
// Read the heap in the same task, before any asynchronous collection.
function receive(tape: CompetitionTape) {
  const bytes = Uint8Array.from(atob(tape.data), (c) => c.charCodeAt(0));
  const data = new Float64Array(bytes.buffer);
  const frames = new Float64Array(13 * (tape.seconds + 5) * 180);
  const expanded = (performance as Memory).memory.usedJSHeapSize;
  return { data, frames, expanded };
}

const release = releaseSite();
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-precise-memory-info'],
});
const rows = [];
try {
  for (const seconds of [180, 1800]) {
    const tape = await competitionTape(release.site, 'north', 'race', seconds);
    for (let attempt = 1; attempt <= 3; attempt++) {
      const page = await browser.newPage();
      try {
        const session = await page.context().newCDPSession(page);
        const heap = async () => {
          await session.send('HeapProfiler.collectGarbage');
          return page.evaluate(() => (performance as Memory).memory.usedJSHeapSize);
        };
        const before = await heap();
        const handle = await page.evaluateHandle(receive, tape);
        const { expanded, inputs, buffer } = await handle.evaluate((r) => ({
          expanded: r.expanded,
          inputs: r.data.byteLength,
          buffer: r.frames.byteLength,
        }));
        assert.equal(inputs, Buffer.byteLength(tape.data, 'base64'));
        const held = await heap();
        await handle.dispose();
        const released = await heap();
        assert.equal(page.url(), 'about:blank');
        const row = {
          seconds,
          attempt,
          digest: tape.digest,
          inputs,
          buffer,
          before,
          expanded,
          held,
          released,
        };
        rows.push(row);
        console.log(seconds, attempt, before, expanded, held, released);
      } finally {
        await page.close();
      }
    }
  }
  const info = { zip: release.manifest.zip, tools: release.tools, chrome: browser.version(), rows };
  writeFileSync(join(release.root, 'observer-heap.json'), JSON.stringify(info, null, 2) + '\n');
} finally {
  await browser.close();
}
