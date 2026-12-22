// Diagnose a disagreement without changing the strict whole-PNG check in
// browser/occlusion.ts. Replay the preceding viewpoints to preserve history.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { checkChrome, start } from '../browser/quality-run';
import type { Example } from '../browser/occlusion-observer';

const picks: Example[] = JSON.parse(
  readFileSync(process.argv[2] ?? 'artifacts/browser/blocked-examples.json', 'utf8'),
);
const selected = Number(process.argv[3] ?? 4);
assert(Number.isInteger(selected) && selected >= 0 && selected < picks.length);
await checkChrome('occlusion', async (page, url, backend, base) => {
  await start(page, url + '?seed=1');
  await page.evaluate(() => window.replayKeys(['', '', '']));
  await page.addStyleTag({ content: '#hud-root {display:none!important}' });
  const rows: { block: number; mode: string; hash: string; calls: number }[] = [];
  for (let block = 0; block < 8; block++) {
    for (let i = 0; i <= selected; i++) {
      const s = picks[i]!;
      const extra = ['hidden', 'empty', 'hidden', 'hidden', 'empty', 'hidden'] as const;
      const sequence = [
        'empty',
        'empty',
        ...(i === selected ? extra : (['hidden'] as const)),
        'control',
      ] as const;
      for (const mode of sequence) {
        const calls = await page.evaluate(
          ({ s, mode, night }) => window.drawExample(s, mode, night),
          { s, mode, night: i % 2 === 0 },
        );
        assert(calls > 0 && calls <= 100);
        const png = await page.screenshot();
        if (i !== selected) continue;
        const hash = createHash('sha256').update(png).digest('hex');
        if (!rows.some((r) => r.hash === hash)) writeFileSync(base + '-' + hash + '.png', png);
        rows.push({ block, mode, hash, calls });
      }
    }
  }
  writeFileSync(base + '.json', JSON.stringify(rows));
  for (const mode of ['empty', 'hidden', 'control']) {
    const counts = new Map<string, number>();
    for (const r of rows) if (r.mode === mode) counts.set(r.hash, 1 + (counts.get(r.hash) ?? 0));
    console.log(backend, mode, Object.fromEntries(counts));
  }
});
