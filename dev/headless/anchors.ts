import { CitySimulation } from '../../src/core';
import { PHILLY_GRAPH, PHILLY_CITY_PACK, PHILLY_WORLD_LAYOUT } from '../../src/data/philly-city';
import { computeAnchorRoute } from '../../src/navigation';
import { ContinuousRun } from './continuous';
import { sweep, sweepId } from './shards';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const full = process.argv.includes('--all');
const dir = full ? 'artifacts/pairs' : 'artifacts/anchors';
mkdirSync(dir, { recursive: true });
const anchors = PHILLY_GRAPH.curbAnchors;
// The first rotation visits every curb as both pickup and destination.
const offsets = full ? Array.from({ length: anchors.length - 1 }, (_, i) => i + 1) : [13];
const pairs = offsets.flatMap((offset) =>
  anchors.map((a, i) => ({ a, b: anchors[(i + offset) % anchors.length]!, seed: 20261219 + i })),
);

async function runShard(count: number, index: number) {
  for (const [id, { a, b, seed }] of pairs.entries()) {
    if (id % count !== index) continue;
    const route = computeAnchorRoute(PHILLY_GRAPH, a.id, b.id);
    if (!route) throw Error(a.id);
    const city = await CitySimulation.create({
      layout: PHILLY_WORLD_LAYOUT,
      roadGraph: PHILLY_GRAPH,
      cityPack: PHILLY_CITY_PACK,
      autoCycleTime: false,
      autoTroubles: true,
      timeOfDay: 'midday',
      seed,
      presetId: 'ff_compact',
      drivingMode: 'Comfort',
    });
    const run = new ContinuousRun(city, a.id);
    try {
      const result = run.ride(
        { pickupAnchorId: a.id, dropoffAnchorId: b.id, tier: 'standard_vip' },
        Math.round(120 * (90 + route.totalDistanceM / 6)),
      );
      const row = { commit, sweepId, seed, id, ...result };
      writeFileSync(
        dir + '/' + id + '.json',
        JSON.stringify(result.passed ? row : { ...row, ...run.evidence() }),
      );
      if (!result.passed) {
        console.error(id, a.id, b.id, result.failure, run.evidence().position);
        process.exitCode = 1;
      }
    } finally {
      run.dispose();
    }
  }
}
function summary() {
  const totals = {
    commit,
    sweepId,
    attempted: pairs.length,
    passed: 0,
    elapsedTicks: 0,
    chunks: 0,
    troubles: 0,
    detours: 0,
    deadlocks: 0,
    resolved: 0,
    unresolved: 0,
  };
  for (const [id, { a, b, seed }] of pairs.entries()) {
    const row = JSON.parse(readFileSync(dir + '/' + id + '.json', 'utf8'));
    if (
      row.passed &&
      row.id === id &&
      row.sweepId === sweepId &&
      row.seed === seed &&
      row.commit === commit &&
      row.pickupAnchorId === a.id &&
      row.dropoffAnchorId === b.id
    ) {
      totals.passed++;
      for (const key of [
        'elapsedTicks',
        'chunks',
        'troubles',
        'deadlocks',
        'resolved',
        'unresolved',
      ] as const)
        totals[key] += row[key];
      totals.detours += Number(row.report.smartDetourAwarded);
    }
  }
  writeFileSync(dir + '-summary.json', JSON.stringify(totals, null, 2));
  console.log('Continuous curb routes', totals);
  if (totals.passed !== pairs.length || totals.unresolved || totals.resolved !== totals.deadlocks)
    process.exitCode = 1;
}
await sweep(import.meta.filename, runShard, summary);
