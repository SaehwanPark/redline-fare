import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { checkChrome, start } from './quality-run';

await checkChrome('continuity', async (page, url, backend, base) => {
  for (const scene of ['straight', 'pan']) {
    await start(page, url + '?' + scene);
    const rows = [];
    for (let i = 1; i <= 600; i++) {
      const row = await page.evaluate(() => {
        const from = performance.now();
        window.replayKeys(['']);
        return { cpuMs: performance.now() - from, ...window.readContinuity() };
      });
      rows.push(row);
      if ([2040, 2046, 2064, 720, 1320, 1800].includes(row.tick)) {
        await page.waitForTimeout(65);
        await page.screenshot({ path: base + '-' + scene + '-' + row.tick + '.png' });
      }
      assert(
        row.instances === row.active &&
          row.active <= 48 &&
          row.backend.endsWith(backend) &&
          row.peak <= 100 &&
          row.maxStep < 0.5,
      );
    }
    const cpu = rows
      .slice(60)
      .map((r) => r.cpuMs)
      .sort((a, b) => a - b);
    console.log('CPU p50/p95', cpu[270], cpu[513]);
    const visible = rows.flatMap((r) => r.projected).filter((e) => e.visible);
    const end = rows.at(-1)!;
    console.log(backend, scene, end.tick, end.peak, end.maxStep, visible.length, rows[340]?.target);
    writeFileSync(base + '-' + scene + '.json', JSON.stringify(rows, null, 2));
    if (!process.argv.includes('--measure-only')) assert.equal(visible.length, 0);
  }
});

if (process.argv.includes('--routes')) {
  const { checkRoutes } = await import('./route-continuity');
  await checkRoutes();
  const { checkOcclusion } = await import('./occlusion');
  await checkOcclusion();
}
