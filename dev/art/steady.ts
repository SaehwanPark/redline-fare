import { writeFileSync } from 'node:fs';
import type { Page } from 'playwright';
import assert from 'node:assert/strict';
import type {} from './steady-probe';

export async function steady(page: Page, base: string, clocks = false) {
  const client = await page.context().newCDPSession(page);
  await client.send('HeapProfiler.enable');
  const rows = [];
  const parts = clocks
    ? ['control', 'hall', 'hands']
    : ['control', 'arm', 'chase', 'hood', 'passenger', 'sun', 'lamps', 'reflections', 'sky'];
  for (const part of parts) {
    const times = 32768;
    const value = await page.evaluate(({ part, times }) => window.artSteady(part, times), {
      part,
      times,
    });
    assert(Number.isFinite(value));
    for (let pass = 1; pass <= 2; pass++) {
      await client.send('HeapProfiler.startSampling', {
        samplingInterval: 1024,
        includeObjectsCollectedByMajorGC: true,
        includeObjectsCollectedByMinorGC: true,
      });
      const sum = await page.evaluate(({ part, times }) => window.artSteady(part, times), {
        part,
        times,
      });
      const { profile } = await client.send('HeapProfiler.stopSampling');
      assert(Number.isFinite(sum));
      let total = 0;
      const labels: Record<string, number> = {};
      function visit(node: typeof profile.head, parent: string) {
        const key =
          parent +
          ' / ' +
          (node.callFrame.functionName || 'anonymous') +
          '@' +
          node.callFrame.lineNumber +
          '.' +
          node.callFrame.columnNumber;
        total += node.selfSize;
        if (node.selfSize > 0) labels[key] = (labels[key] ?? 0) + node.selfSize;
        for (const child of node.children ?? []) visit(child, key);
      }
      visit(profile.head, '');
      rows.push({ part, pass, times, sum, total, labels });
      console.log(part, pass, (total / times).toFixed(2));
    }
  }
  writeFileSync(base + '.steps.json', JSON.stringify(rows));
}
