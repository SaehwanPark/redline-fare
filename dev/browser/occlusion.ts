import assert from 'node:assert/strict';
import { writeFileSync, readFileSync } from 'node:fs';
import { checkChrome, start } from './quality-run';
import type { Example } from './occlusion-observer';
export async function checkOcclusion() {
  const picks: Example[] = JSON.parse(
    readFileSync('artifacts/browser/blocked-examples.json', 'utf8'),
  );
  for (const added of [true, false]) assert.equal(picks.filter((e) => e.added === added).length, 8);
  await checkChrome('occlusion', async (page, url, backend, base) => {
    await start(page, url + '?seed=1');
    await page.evaluate(() => window.replayKeys(['', '', '']));
    await page.addStyleTag({
      content: '#hud-root {display:none!important}',
    });
    const rows = [];
    for (const [i, s] of picks.entries()) {
      const night = i % 2 === 0;
      let peak = 0;
      const capture = async (mode: 'empty' | 'hidden' | 'control') => {
        const calls = await page.evaluate(
          ({ s, mode, night }) => window.drawExample(s, mode, night),
          { s, mode, night },
        );
        peak = Math.max(peak, calls);
        assert(calls > 0 && calls <= 100, backend + ' ' + calls);
        return page.screenshot({ path: base + '-' + i + '-' + mode + '.png' });
      };
      await capture('empty');
      const empty = await capture('empty');
      const hidden = await capture('hidden');
      const control = await capture('control');
      rows.push({
        i,
        added: s.added,
        seed: s.seed,
        presetId: s.presetId,
        tick: s.tick,
        night,
        dist: s.dist,
        peak,
        same: hidden.equals(empty),
        control: !control.equals(empty),
      });
    }
    console.log(
      backend,
      rows.length,
      'screened',
      rows.filter((r) => r.same).length,
      'visible controls',
      rows.filter((r) => r.control).length,
    );
    writeFileSync(base + '.json', JSON.stringify(rows));
    assert(rows.every((r) => r.same && r.control));
  });
}
