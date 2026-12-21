import { expect, it } from 'vitest';
import {
  checkRun,
  compareMetrics,
  parseRecording,
  references,
} from '../dev/headless/course-checks';
import { runCourse } from '../dev/headless/course-run';
import { CENTER_SEED } from '../src/data/skills-course';
import { STOCK_ASSISTS } from '../src/shared/driver-settings';
import { DEFAULT_UPGRADE_LOADOUT } from '../src/shared/upgrades';

it('detects a distance or timing regression independently for each vehicle, mode and surface', () => {
  const table = references();
  expect(table.size).toBe(72);
  const base = table.get('ff_compact-Comfort-asphalt')!;
  expect(compareMetrics({ ...base, brakingM: base.brakingM + 0.1 }, base).errors).toEqual([]);
  for (const [key, value] of Object.entries(base)) {
    const shifted = { ...base, [key]: value + 10 };
    expect(compareMetrics(shifted, base).errors[0]).toContain(key);
  }
  expect(compareMetrics({ ...base, peakSpin: NaN }, base).errors[0]).toContain('peakSpin');
});

it('replays the shorter-stopping RR and rejects invalid samples and skipped gates', async () => {
  const run = await runCourse({
    seed: CENTER_SEED,
    presetId: 'rr_classic',
    drivingMode: 'Sport',
    surface: 'asphalt',
    parts: DEFAULT_UPGRADE_LOADOUT,
    assists: STOCK_ASSISTS,
  });
  expect(checkRun(run)).toEqual([]);
  const recording = parseRecording(JSON.parse(JSON.stringify(run)));
  const repeat = await runCourse(recording.config, recording.input);
  expect(repeat.result).toEqual(run.result);
  const badSamples = [recording.input.samples[0], recording.input.samples[0]];
  expect(() => parseRecording({ ...run, input: { ...run.input, samples: badSamples } })).toThrow(
    'transition tick',
  );
  expect(
    checkRun({ ...run, result: { ...run.result, gates: run.result.gates.slice(1) } }),
  ).toContain('Missing or out-of-order gates');
});
