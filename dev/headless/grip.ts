import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { exercises, measure } from '../grip-lab';
const folder = 'artifacts/grip';
mkdirSync(folder, { recursive: true });
const results = [];
for (const exercise of exercises) {
  const run = await measure(exercise);
  const replay = await measure(exercise, run.drivingMode, run.baseSurface, run.inputs);
  assert.deepEqual(replay.telemetry, run.telemetry);
  writeFileSync(folder + '/' + exercise + '.json', JSON.stringify(run));
  results.push(run.result);
}
console.table(results);
writeFileSync(folder + '/results.json', JSON.stringify(results, null, 2));
