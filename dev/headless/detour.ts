import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { CitySimulation } from '../../src/core';
import type { TroubleKind } from '../../src/shared';
import { ContinuousRun } from './continuous';

/** Drive the alternate road all the way to the curb before counting a detour. */
export function checkDetour(
  city: CitySimulation,
  pickupAnchorId: string,
  dropoffAnchorId: string,
  kind: TroubleKind,
) {
  const run = new ContinuousRun(city, pickupAnchorId);
  try {
    const result = run.ride({ pickupAnchorId, dropoffAnchorId, tier: 'standard_vip' }, 28800, kind);
    if (!result.passed) {
      const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
      mkdirSync('artifacts', { recursive: true });
      writeFileSync(
        'artifacts/detour-' + run.seed + '.json',
        JSON.stringify({ commit, kind, ...result, ...run.evidence() }),
      );
    }
    return {
      passed: result.passed,
      ticks: result.elapsedTicks,
      simTimeSec: result.elapsedTicks / 120,
      anomalies: [],
      metrics: {
        troubleEdge: result.detour?.edgeId ?? 'none',
        blocksAhead: result.detour?.ahead ?? -1,
        troubleReroutes: result.detour?.reroutes ?? 0,
        troubleAvoided: result.detour?.excluded ?? false,
        smartDetourAwarded: result.report?.smartDetourAwarded ?? false,
        detourBonus: result.report?.detourBonus ?? 0,
        eta: result.report?.etaSec ?? 0,
        duration: result.report?.durationSec ?? 0,
        failure: result.failure?.reason ?? 'none',
      },
    };
  } finally {
    run.dispose();
  }
}
