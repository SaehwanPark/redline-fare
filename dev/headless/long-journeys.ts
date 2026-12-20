import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { CitySimulation } from '../../src/core';
import { PHILLY_GRAPH, PHILLY_CITY_PACK, PHILLY_WORLD_LAYOUT } from '../../src/data/philly-city';
import { VEHICLE_PRESET_ORDER } from '../../src/shared';
import { drive } from './route-driver';
import { ContinuousRun } from './continuous';
import { sweep, sweepId } from './shards';

const dir = 'artifacts/long-journeys';
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const sessions = [20261219, 1337, 99999].flatMap((seed) =>
  VEHICLE_PRESET_ORDER.map((presetId) => ({ seed, presetId })),
);
const duration = 2 * 3600 * 120;
mkdirSync(dir, { recursive: true });

// Ordinary driving inputs only. If accelerating against an obstacle, make one
// reversing attempt. Never restart the independent 10-second stationary timer.
function makePilot(reversals: number[]) {
  let blocked = 0;
  let reverseUntil = -1;
  let cooldownUntil = 0;
  return (city: CitySimulation) => {
    const u = drive(city);
    const v = city.getVehicleSnapshot();
    if (city.dispatch.isAutoStopping()) {
      blocked = 0;
      reverseUntil = -1;
      return u;
    }
    blocked = v.speedMs < 0.4 && u.throttle > 0.6 && v.tick >= cooldownUntil ? blocked + 1 : 0;
    if (blocked >= 6 * 120) {
      reversals.push(v.tick);
      reverseUntil = v.tick + 160;
      cooldownUntil = v.tick + 30 * 120;
      blocked = 0;
    }
    if (v.tick < reverseUntil) {
      u.throttle = 0;
      u.brake = 0.7;
      u.steer = -u.steer;
    }
    return u;
  };
}

async function runShard(count: number, index: number) {
  for (const [id, { seed, presetId }] of sessions.entries()) {
    if (id % count !== index) continue;
    const city = await CitySimulation.create({
      seed,
      presetId,
      layout: PHILLY_WORLD_LAYOUT,
      roadGraph: PHILLY_GRAPH,
      cityPack: PHILLY_CITY_PACK,
      drivingMode: 'Comfort',
      timeOfDay: 'midday',
      autoTroubles: true,
      autoCycleTime: true,
    });
    const reversals: number[] = [];
    const run = new ContinuousRun(city, undefined, makePilot(reversals));
    const rides = [];
    let timeChanges = 0;
    const unsub = city.sim.eventBus.subscribe((e) => {
      if (e.type === 'time_of_day_change') timeChanges++;
    });
    try {
      const v = city.getVehicleSnapshot();
      while (v.tick < duration) {
        // Includes the trip to an unselected, potentially distant pickup.
        const r = run.ride(undefined, 600 * 120);
        rides.push(r);
        if (!r.passed) break;
      }
      const state = city.getProgression();
      const passed =
        rides.every((r) => r.passed) &&
        v.tick >= duration &&
        timeChanges >= 60 &&
        city.sim.getPoseRevision() === 0 &&
        state.completedCalls === rides.length;
      const result = {
        id,
        commit,
        sweepId,
        seed,
        presetId,
        ticks: v.tick,
        timeChanges,
        reversals,
        passed,
        completed: state.completedCalls,
        wallet: state.wallet,
        chunks: rides.reduce((n, r) => n + r.chunks, 0),
        troubles: rides.reduce((n, r) => n + r.troubles, 0),
        deadlocks: rides.reduce((n, r) => n + r.deadlocks, 0),
        resolved: rides.reduce((n, r) => n + r.resolved, 0),
      };
      writeFileSync(
        dir + '/' + id + '.json',
        JSON.stringify({ ...result, rides, ...(passed ? {} : run.evidence()) }),
      );
      console.log(
        id,
        presetId,
        seed,
        state.completedCalls,
        reversals,
        passed ? 'passed' : rides.at(-1)?.failure,
      );
      if (!passed) process.exitCode = 1;
    } finally {
      unsub();
      run.dispose();
    }
  }
}
function summary() {
  const totals = {
    commit,
    sweepId,
    sessions: 0,
    ticks: 0,
    completed: 0,
    timeChanges: 0,
    chunks: 0,
    troubles: 0,
    deadlocks: 0,
    resolved: 0,
    reversals: 0,
  };
  for (const [id, spec] of sessions.entries()) {
    const r = JSON.parse(readFileSync(dir + '/' + id + '.json', 'utf8'));
    if (
      r.id !== id ||
      r.sweepId !== sweepId ||
      r.commit !== commit ||
      r.seed !== spec.seed ||
      r.presetId !== spec.presetId
    )
      throw Error('Unexpected session ' + id);
    if (r.passed) totals.sessions++;
    totals.reversals += r.reversals.length;
    for (const k of [
      'ticks',
      'completed',
      'timeChanges',
      'chunks',
      'troubles',
      'deadlocks',
      'resolved',
    ] as const)
      totals[k] += r[k];
  }
  writeFileSync(dir + '-summary.json', JSON.stringify(totals, null, 2));
  console.log(totals);
  if (totals.sessions !== sessions.length || totals.deadlocks !== totals.resolved)
    process.exitCode = 1;
}

await sweep(import.meta.filename, runShard, summary);
