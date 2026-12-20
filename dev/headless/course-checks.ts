import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { parseReplayDocument } from '../../src/core/replay';
import { gates } from '../../src/data/skills-course';
import { isDriverAssists, STOCK_ASSISTS } from '../../src/shared/driver-settings';
import { isSurfaceTag } from '../../src/shared/surfaces';
import { FIXED_DT } from '../../src/shared/types';
import { DEFAULT_UPGRADE_LOADOUT, isUpgradeLoadout } from '../../src/shared/upgrades';
import { MAX_TICKS, type runCourse } from './course-run';

export type Recording = Awaited<ReturnType<typeof runCourse>>;
type Metrics = Recording['result']['metrics'];
type Metric = keyof Metrics;

// Absolute floor in the metric's units, then a fraction of that configuration's reference.
const tolerances: Record<Metric, [number, number]> = {
  accelerationSec: [0.12, 0.05],
  peakSpin: [0.03, 0.08],
  spinSec: [0.1, 0.08],
  tcsSec: [0.15, 0.1],
  brakeEntryKmh: [0.9, 0],
  brakingM: [0.6, 0.07],
  absSec: [0.15, 0.1],
  brakeErrorM: [1, 0],
  yawDegS: [0, 0.08],
  bodySlipDeg: [1, 0],
  radiusM: [1, 0],
  exitKmh: [1, 0],
  recoverySec: [0.25, 0],
  lateralM: [0.18, 0],
  arrivalLateralM: [0.1, 0],
  stopErrorM: [0.02, 0],
};
const fields = Object.keys(tolerances) as Metric[];

export function references() {
  const file = new URL('./fixtures/course-stock.csv', import.meta.url);
  const rows = readFileSync(file, 'utf8').trim().split(/\r?\n/);
  assert.equal(rows.shift(), ['condition', ...fields].join(','));
  const table = new Map<string, Metrics>();
  for (const row of rows) {
    const [name, ...values] = row.split(',');
    assert(name && !table.has(name) && values.length === fields.length);
    assert(values.every((v) => v.length && Number.isFinite(Number(v))));
    table.set(name, Object.fromEntries(fields.map((f, i) => [f, Number(values[i])])) as Metrics);
  }
  return table;
}

export function compareMetrics(actual: Metrics, reference: Metrics) {
  const errors: string[] = [];
  const delta = {} as Metrics;
  for (const key of fields) {
    const [floor, fraction] = tolerances[key];
    const max = Math.max(floor, reference[key] * fraction);
    const diff = actual[key] - reference[key];
    if (!Number.isFinite(diff) || actual[key] < 0 || Math.abs(diff) > max + 1e-9)
      errors.push(key + ' ' + actual[key] + ' outside ' + reference[key] + ' ± ' + max.toFixed(4));
    delta[key] = Number(diff.toFixed(5));
  }
  return { delta, errors };
}

export function checkRun(run: Recording) {
  const { ticks, gates: cleared, metrics } = run.result;
  const errors = [...run.errors];
  if (
    cleared.length !== gates.length ||
    cleared.at(-1) !== ticks ||
    cleared.some((t, i) => t <= (cleared[i - 1] ?? 0))
  )
    errors.push('Missing or out-of-order gates');
  if (metrics.stopErrorM > 0.02 || metrics.brakeErrorM > gates[1]!.radius)
    errors.push('Stop outside the target');
  if (run.config.drivingMode === 'Comfort' && metrics.spinSec > 0.1)
    errors.push('Sustained wheelspin in Comfort');
  if (metrics.recoverySec < 0) errors.push('No S-bend recovery before lateral input');
  return errors;
}

export function parseRecording(raw: unknown): Recording {
  assert(raw && typeof raw === 'object' && 'input' in raw && 'config' in raw && 'result' in raw);
  const input = parseReplayDocument(raw.input);
  const { config, result, errors } = raw as Recording;
  assert(config && input && isSurfaceTag(config.surface), 'Invalid course or input');
  assert(isDriverAssists(config.assists) && isUpgradeLoadout(config.parts));
  assert(Number.isInteger(config.seed) && config.seed >= 0 && config.seed <= 0xffffffff);
  assert(
    input.seed === config.seed &&
      input.presetId === config.presetId &&
      input.drivingMode === config.drivingMode,
  );
  assert(
    input.dtSec === FIXED_DT &&
      input.totalTicks > 0 &&
      input.totalTicks <= MAX_TICKS &&
      input.samples[0]?.tick === 0,
  );
  let previous = -1;
  for (const sample of input.samples) {
    assert(sample.tick > previous && sample.tick < input.totalTicks, 'Invalid transition tick');
    assert(
      [sample.throttle, sample.brake, sample.handbrake].every((v) => v >= 0 && v <= 1) &&
        Math.abs(sample.steer) <= 1,
      'Invalid control',
    );
    assert(
      isDeepStrictEqual(sample.assists ?? STOCK_ASSISTS, config.assists),
      'Inconsistent assist levels',
    );
    previous = sample.tick;
  }
  assert(
    result?.ticks === input.totalTicks && Array.isArray(result.gates) && Array.isArray(errors),
  );
  assert(
    typeof result.trace === 'string' && fields.every((f) => Number.isFinite(result.metrics?.[f])),
  );
  return { config, input, result, errors };
}

export function stockRun(config: Recording['config']) {
  return (
    isDeepStrictEqual(config.parts, DEFAULT_UPGRADE_LOADOUT) &&
    isDeepStrictEqual(config.assists, STOCK_ASSISTS)
  );
}
