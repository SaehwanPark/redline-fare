import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { readTrack } from '../legends/run';
import { sourceRevision } from '../headless/revision';
import { isVehicleId, VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import { legends } from '../../src/shared/circuit/legends';
import { parseSetup, courses, circuitPreset } from '../../src/shared/circuit/setup';
import { levels, styles } from '../../src/shared/circuit/difficulty';
import { stationBefore } from '../../src/core/competition/field';
import { runRace } from './race-run';

const [model, course] = process.argv.slice(2);
const id = courses.find((c) => c.id === course)!.id;
assert([...VEHICLE_PRESET_ORDER, ...legends].some((m) => m === model));
const setup = parseSetup({
  id,
  car: model,
  legend: model,
  group: isVehicleId(model) ? 'road' : 'legends',
});
const preset = circuitPreset(setup);
const track = readTrack(id);
const trial = process.argv.includes('--trial');
const validation = process.argv.includes('--validation');
const seeds = trial ? [71] : validation ? [26001, 26002, 26003] : [71, 607, 9001];
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/31/solo';
const revision = sourceRevision();
mkdirSync(dir, { recursive: true });
const entries = [{ preset, mode: setup.mode, start: stationBefore(track, 125), style: styles.Pro }];
const times: number[] = [];
for (const level of levels) {
  entries[0]!.style = styles[level];
  const laps = [];
  for (const seed of seeds) {
    const spec = { track, entries, laps: 1, seed };
    const { controls, report } = await runRace(spec);
    if (!trial) assert.deepEqual((await runRace(spec, controls)).report, report);
    const ticks = report.finish[0]! - report.lines[0]![0]!;
    laps.push(ticks);
    writeFileSync(
      dir + '/' + [model, id, level, seed].join('-') + '.json',
      JSON.stringify({ revision, model, level, lapTicks: ticks, ...report }),
    );
  }
  laps.sort((a, b) => a - b);
  times.push(laps[Math.floor(laps.length / 2)]!);
}
console.log(
  model,
  id,
  times.map((t) => (t / 120).toFixed(3)),
);
assert(times.every((t, i) => i === 0 || t < times[i - 1]!));
