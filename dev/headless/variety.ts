import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { CitySimulation } from '../../src/core';
import {
  PHILLY_CITY_PACK as cityPack,
  PHILLY_GRAPH as graph,
  PHILLY_WORLD_LAYOUT as layout,
} from '../../src/data/philly-city';
import { classifyTurnManeuver } from '../../src/navigation';
import { VEHICLE_PRESET_ORDER, clamp } from '../../src/shared';
import { ContinuousRun } from './continuous';
import { makePilot } from './route-driver';
import { sweep, sweepId } from './shards';

const seedArg = process.argv.slice(2).find((arg) => arg.startsWith('--seed'));
if (seedArg && !/^--seed=\d{1,10}$/.test(seedArg)) throw Error('Use --seed=<uint32>');
const seed = seedArg ? Number(seedArg.slice('--seed='.length)) : 20261219;
assert(seed <= 0xffffffff, 'Use --seed=<uint32>');
const dir = seedArg ? 'artifacts/variety-' + seed : 'artifacts/variety';
mkdirSync(dir, { recursive: true });
const metric = () => ({ metres: 0, shared: 0, turns: 0 });
async function sample(id: number) {
  const presetId = VEHICLE_PRESET_ORDER[id]!;
  const city = await CitySimulation.create({
    seed,
    presetId,
    roadGraph: graph,
    layout,
    cityPack,
    autoCycleTime: true,
    autoTroubles: true,
    timeOfDay: 'midday',
    drivingMode: 'Comfort',
  });
  const history: Set<number>[] = [];
  const pilot = makePilot([]);
  let pickup = metric(),
    trip = metric(),
    covered = new Set<number>(),
    prior = -1;
  const run = new ContinuousRun(city, undefined, (c) => {
    const phase = c.dispatch.getPhase();
    if (phase === 'to_pickup' || phase === 'to_dropoff') {
      const leg = phase === 'to_pickup' ? pickup : trip;
      const v = c.getVehicleSnapshot();
      const e = graph.edges[c.navigation.getCurrentEdgeIndex()]!;
      // Count actual travel in 5 m bins on directed edges. Exclude automatic alignment.
      const along = (v.position.x - e.startX) * e.dirX + (v.position.z - e.startZ) * e.dirZ;
      const bin = e.index * 10000 + Math.floor(clamp(along, 0, e.lengthM) / 5);
      const ds = Math.hypot(v.position.x - v.prevPosition.x, v.position.z - v.prevPosition.z);
      if (ds > 0) {
        covered.add(bin);
        leg.metres += ds;
        if (history.some((record) => record.has(bin))) leg.shared += ds;
        if (
          prior !== -1 &&
          prior !== e.index &&
          classifyTurnManeuver(graph.edges[prior]!, e) !== 'straight'
        )
          leg.turns++;
        prior = e.index;
      }
    } else prior = -1;
    return pilot(c);
  });
  const rows = [];
  try {
    for (let n = 0; n < 16; n++) {
      pickup = metric();
      trip = metric();
      covered = new Set();
      prior = -1;
      const r = run.ride(undefined, 72000);
      assert(
        r.passed && 'pickupAnchorId' in r && 'dropoffAnchorId' in r,
        JSON.stringify([id, n, r.failure]),
      );
      rows.push({
        pickup,
        trip,
        from: graph.anchorById.get(r.pickupAnchorId)!.district,
        to: graph.anchorById.get(r.dropoffAnchorId)!.district,
        pair: r.pickupAnchorId + '>' + r.dropoffAnchorId,
      });
      history.push(covered);
      if (history.length > 3) history.shift();
    }
    return rows;
  } finally {
    run.dispose();
  }
}
async function shard(count: number, index: number) {
  for (let i = index; i < VEHICLE_PRESET_ORDER.length; i += count) {
    writeFileSync(
      dir + '/' + i + '.json',
      JSON.stringify({ sweepId, seed, rows: await sample(i) }),
    );
  }
}
function summary() {
  const rows = VEHICLE_PRESET_ORDER.flatMap((_, i) => {
    const record = JSON.parse(readFileSync(dir + '/' + i + '.json', 'utf8')) as {
      sweepId: string;
      seed: number;
      rows: Awaited<ReturnType<typeof sample>>;
    };
    assert.equal(record.sweepId, sweepId);
    assert.equal(record.seed, seed);
    return record.rows.slice(1);
  });
  console.log(rows.length, 'rides', new Set(rows.map((r) => r.pair)).size, 'unique pairs');
  for (const key of ['pickup', 'trip'] as const) {
    const legs = rows.map((row) => row[key]);
    const total = legs.reduce((a, l) => a + l.metres, 0);
    const districts: Record<string, number> = {};
    const distances = [0, 0, 0],
      turns = [0, 0, 0];
    for (const row of rows) {
      const district = key === 'pickup' ? row.from : row.to;
      districts[district] = (districts[district] ?? 0) + 1;
      const leg = row[key];
      const d = leg.metres < 750 ? 0 : leg.metres < 1500 ? 1 : 2;
      distances[d] = distances[d]! + 1;
      const t = leg.turns < 3 ? 0 : leg.turns < 6 ? 1 : 2;
      turns[t] = turns[t]! + 1;
    }
    console.log(key, {
      share: legs.reduce((a, l) => a + l.shared, 0) / total,
      mean: total / rows.length,
      distances,
      turns,
      districts,
    });
  }
}
await sweep(import.meta.filename, shard, summary);
