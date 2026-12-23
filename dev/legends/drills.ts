import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import index from '../../src/data/generated/circuit-index.json';
import { sections } from '../../src/shared/circuit/practice';
import { legends } from '../../src/shared/circuit/legends';
import { courses } from '../../src/shared/circuit/setup';
import { devices } from '../circuit/devices';
import { sourceRevision } from '../headless/revision';
import { recordControls } from './inputs';

const root = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/legends/menu';
mkdirSync(root, { recursive: true });
const results = [];
const all = process.argv.includes('--all');
for (const { id } of courses)
  for (const practice of all ? sections(id, index[id]).keys() : [id === 'north' ? 1 : 0]) {
    console.log(id, practice);
    for (const car of legends)
      for (const device of devices) {
        const run = { id, car, device, laps: 1, practice };
        const { ticks, poses, input, section } = await recordControls(run);
        const retry = await recordControls(run);
        assert.deepEqual(
          [ticks, poses, input, section],
          [retry.ticks, retry.poses, retry.input, retry.section],
        );
        assert(section && section.elapsed > 0 && !retry.best);
        results.push({ id, car, device, practice: run.practice, ticks, poses, input, section });
      }
  }
assert.equal(results.length, all ? 360 : 45);
writeFileSync(
  root + (all ? '/sections.json' : '/drills.json'),
  JSON.stringify({ revision: sourceRevision(), results }, null, 2) + '\n',
);
console.log(results.length, 'repeatable practice runs');
