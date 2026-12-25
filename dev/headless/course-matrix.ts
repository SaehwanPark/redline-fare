import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { CENTER_SEED } from '../../src/data/skills-course';
import { STOCK_ASSISTS } from '../../src/shared/driver-settings';
import { DRIVING_MODE_ORDER, VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import { SURFACE_TAGS } from '../../src/shared/surfaces';
import { DEFAULT_UPGRADE_LOADOUT } from '../../src/shared/upgrades';
import { sourceRevision } from './revision';
import { runCourse, type CourseConfig } from './course-run';
import {
  checkRun,
  compareMetrics,
  parseRecording,
  references,
  stockRun,
  type Recording,
} from './course-checks';

const {
  values: { replay, compare, out },
} = parseArgs({
  options: { replay: { type: 'string' }, compare: { type: 'string' }, out: { type: 'string' } },
});
const load = (file: string) => parseRecording(JSON.parse(readFileSync(file, 'utf8')));
async function checkPlayback(recording: Recording) {
  const repeated = await runCourse(recording.config, recording.input);
  const errors = checkRun(repeated);
  if (!isDeepStrictEqual(repeated.input, recording.input)) errors.push('Input transitions changed');
  if (!isDeepStrictEqual(repeated.result, recording.result))
    errors.push('Replayed trace, gate ticks or measurements changed');
  return errors;
}
const condition = ({ presetId, drivingMode, surface }: CourseConfig) =>
  [presetId, drivingMode, surface].join('-');

async function matrix(dir: string, before?: string) {
  assert(!before || resolve(dir) !== resolve(before), 'Use a separate output directory');
  const stock = references();
  const commit = sourceRevision();
  const summary = [];
  mkdirSync(dir, { recursive: true });
  for (const presetId of VEHICLE_PRESET_ORDER) {
    for (const drivingMode of DRIVING_MODE_ORDER) {
      for (const surface of SURFACE_TAGS) {
        const config = {
          presetId,
          drivingMode,
          surface,
          seed: CENTER_SEED,
          parts: DEFAULT_UPGRADE_LOADOUT,
          assists: STOCK_ASSISTS,
        };
        const name = condition(config);
        const file = name + '.json';
        const reference = stock.get(name);
        assert(reference, 'Missing reference for ' + name);
        const previous = before ? load(join(before, file)) : undefined;
        if (previous) assert.deepEqual(previous.config, config, 'Mismatched recording ' + name);
        const run = await runCourse(config, previous?.input);
        const path = join(dir, file);
        const command = 'pnpm run test:courses -- --replay=' + JSON.stringify(path);
        writeFileSync(path, JSON.stringify({ commit, command, ...run }) + '\n');
        const errors = checkRun(run);
        const baseline = compareMetrics(run.result.metrics, reference);
        errors.push(...baseline.errors);
        const comparison = previous && compareMetrics(run.result.metrics, previous.result.metrics);
        if (comparison) errors.push(...comparison.errors);
        const playbackErrors = await checkPlayback(load(path));
        errors.push(...playbackErrors);
        if (errors.length) console.error(name, errors, command);
        summary.push({
          name,
          command,
          ticks: run.result.ticks,
          score: run.result.score,
          gates: run.result.gates.length,
          replayMatched: !playbackErrors.length,
          traceChanged: previous ? previous.result.trace !== run.result.trace : undefined,
          metrics: run.result.metrics,
          delta: comparison?.delta ?? baseline.delta,
          errors,
        });
      }
    }
    console.log(presetId, summary.length, 'runs + replays');
  }
  assert.equal(summary.length, 72);
  assert.equal(stock.size, summary.length);
  const failed = summary.filter((s) => s.errors.length).length;
  const report = { commit, reference: before ?? 'course-stock.csv', failed, summary };
  writeFileSync(join(dir, 'summary.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('Results', dir, 'failures', failed);
  if (failed) process.exitCode = 1;
}

if (replay) {
  assert(!compare && !out, 'Replay uses one file and does not write results');
  const row = load(replay);
  const errors = await checkPlayback(row);
  if (stockRun(row.config)) {
    const baseline = references().get(condition(row.config));
    assert(baseline);
    errors.push(...compareMetrics(row.result.metrics, baseline).errors);
  }
  console.log(condition(row.config), row.result, errors);
  if (errors.length) process.exitCode = 1;
} else
  await matrix(out ?? (compare ? 'artifacts/course-comparison' : 'artifacts/courses'), compare);
