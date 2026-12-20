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

const modes = [];
for (const surface of ['asphalt', 'cobblestone', 'trolley_rail'] as const) {
  for (const mode of ['Comfort', 'Sport', 'Drift'] as const) {
    for (const exercise of ['W', 'mouse-L', 'key-R'] as const) {
      const { result } = await measure(exercise, mode, surface);
      if (mode === 'Comfort') assert(result.spin === 0);
      modes.push({ mode, surface, ...result });
    }
  }
}
writeFileSync(folder + '/modes.json', JSON.stringify(modes, null, 2));
for (const row of results) {
  if (row.exercise === 'W') {
    assert(row.target && row.target <= 3.35 && row.kmh > 73);
    assert(row.skid === 0 && row.spin === 0 && row.peak <= 0.1 && row.tcs === 0);
  }
  if (row.radius) {
    const digital = row.exercise.startsWith('key');
    assert(Math.abs(row.radius - (digital ? 24 : 30)) < 3);
    assert(Math.abs(row.kmh - (digital ? 48 : 62)) < 4);
    assert.equal(row.spin, 0);
  }
}
assert.equal(results.find((r) => r.exercise === '60%')?.skid, 0);
assert(results.some((r) => r.exercise === 'step' && r.tcs > 0));
