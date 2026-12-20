import { makePilot } from './route-driver';
import { sweep, sweepId } from './shards';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { sourceRevision } from './revision';
import { CitySimulation } from '../../src/core';
import { PHILLY_GRAPH, PHILLY_WORLD_LAYOUT, PHILLY_CITY_PACK } from '../../src/data/philly-city';
import {
  TIME_STAGE_ORDER,
  VEHICLE_PRESET_ORDER,
  DEFAULT_UPGRADE_LOADOUT,
  type PassengerTier,
  type UpgradeLoadout,
} from '../../src/shared';
import { ContinuousRun } from './continuous';
const routes = [
  ['anc_cc_market_w', 'anc_oc_5th_cobble'],
  ['anc_pk_art_museum', 'anc_oc_3rd_elfreth'],
  ['anc_oc_south_east', 'anc_cc_city_hall_n'],
  ['anc_hw_vine_w', 'anc_cc_city_hall_s'],
] as const;
const tiers: PassengerTier[] = ['standard_vip', 'late', 'thrill'];
const tuned: UpgradeLoadout = { turbo: 2, suspension: 2, tires: 2, brakes: 2 };
const commit = sourceRevision();
mkdirSync('artifacts/matrix', { recursive: true });
async function runShard(count: number, index: number) {
  for (const [di, [pickupAnchorId, dropoffAnchorId]] of routes.entries()) {
    for (const [ti, timeOfDay] of TIME_STAGE_ORDER.entries()) {
      for (const [vi, presetId] of VEHICLE_PRESET_ORDER.entries()) {
        for (const upgrades of [DEFAULT_UPGRADE_LOADOUT, tuned]) {
          const id = ((di * 4 + ti) * 8 + vi) * 2 + Number(upgrades === tuned);
          if (id % count !== index) continue;
          const seed = 20261219 + di * 100 + ti * 13;
          const tier = tiers[(di + ti) % 3]!;
          const city = await CitySimulation.create({
            layout: PHILLY_WORLD_LAYOUT,
            roadGraph: PHILLY_GRAPH,
            cityPack: PHILLY_CITY_PACK,
            autoCycleTime: false,
            autoTroubles: true,
            timeOfDay,
            seed,
            presetId,
            upgrades,
            drivingMode: 'Comfort',
          });
          const reversals: number[] = [];
          const run = new ContinuousRun(city, pickupAnchorId, makePilot(reversals));
          const result = run.ride({ tier, pickupAnchorId, dropoffAnchorId });
          const row = {
            id,
            reversals,
            commit,
            sweepId,
            seed,
            timeOfDay,
            presetId,
            upgrades,
            ...result,
          };
          if (!result.passed) process.exitCode = 1;
          writeFileSync(
            'artifacts/matrix/' + id + '.json',
            JSON.stringify(result.passed ? row : { ...row, ...run.evidence() }),
          );
          if (!result.passed) console.log(id, result.failure, run.evidence().position);
          run.dispose();
        }
      }
    }
  }
}

function summary() {
  const rows = Array.from({ length: 256 }, (_, id) => {
    const row: ReturnType<ContinuousRun['ride']> & { id: number; commit: string; sweepId: string } =
      JSON.parse(readFileSync('artifacts/matrix/' + id + '.json', 'utf8'));
    if (row.id !== id || row.commit !== commit || row.sweepId !== sweepId)
      throw Error('Unexpected result for ride ' + id);
    return row;
  });
  const totals = [0, 1].map((tier) => {
    const sample = rows.filter((_, i) => i % 2 === tier);
    const complete = sample.filter((r) => r.passed);
    const sum = (metric: (r: (typeof rows)[number]) => number) =>
      complete.reduce((acc, r) => acc + metric(r), 0);
    return {
      setup: tier ? 'all tier 2' : 'stock',
      completed: complete.length,
      seconds: sum((r) => r.elapsedTicks) / 120,
      rideSeconds: sum((r) => r.report?.durationSec ?? 0),
      etaSeconds: sum((r) => r.report?.etaSec ?? 0),
      net: sum((r) => r.report?.totalPayout ?? 0),
      chunks: sum((r) => r.chunks),
      troubles: sum((r) => r.troubles),
      detours: sum((r) => Number(r.report?.smartDetourAwarded)),
      deadlocks: sample.reduce((n, r) => n + r.deadlocks, 0),
      resolved: sample.reduce((n, r) => n + r.resolved, 0),
      unresolved: sample.reduce((n, r) => n + r.unresolved, 0),
    };
  });
  console.table(totals);
  writeFileSync(
    'artifacts/matrix-summary.json',
    JSON.stringify({ commit, sweepId, totals }, null, 2),
  );
  if (
    rows.some((r) => !r.passed || r.chunks === 0 || r.unresolved > 0) ||
    totals.some((t) => !t.troubles || !t.detours)
  )
    process.exitCode = 1;
}

await sweep(import.meta.filename, runShard, summary);
