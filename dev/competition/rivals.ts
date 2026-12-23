import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { rivals, recordChallenge, type Rivals } from '../../src/shared/circuit/rivals';
import { rivalMatch } from './rival-run';
import { sourceRevision } from '../headless/revision';
const seed = Number(process.argv[2] ?? 71);
const trial = process.argv.includes('--trial');
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/32/test';
mkdirSync(dir, { recursive: true });
const attempts = [];
for (const leader of [0, 1] as const) {
  let progress: Rivals = { cleared: 0, last: [] };
  for (const [i, r] of rivals.entries()) {
    const { run, dispose } = await rivalMatch(i, leader, seed);
    try {
      for (const win of trial ? [false, true] : [false, true, true]) {
        const { controls, report } = run(win);
        const result = report.result;
        console.log(
          r.name,
          leader,
          win,
          result?.winner,
          result?.reason,
          result?.round,
          report.ticks,
          report.hits,
          report.strength.toFixed(2),
          report.fast.toFixed(2),
          report.contacts.length,
        );
        if (trial) continue;
        assert(result && result.winner === (win ? 0 : 1));
        assert(result.reason === 'pass' || result.reason === 'breakaway');
        assert.deepEqual(run(win, controls).report, report);
        const previous = progress.cleared;
        progress = recordChallenge(progress, result);
        assert.equal(progress.cleared, i + Number(win));
        attempts.push({ ...report, previous, cleared: progress.cleared });
      }
    } finally {
      dispose();
    }
  }
}
if (!trial) {
  for (const i of rivals.keys()) {
    for (const leader of [0, 1])
      assert(attempts.some((r) => r.rival === i && r.leader === leader && r.hits > 0));
  }
  writeFileSync(
    dir + '/rivals-' + seed + '.json',
    JSON.stringify({ revision: sourceRevision(), seed, attempts }),
  );
}
