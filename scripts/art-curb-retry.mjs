// Run under node --import tsx. Load the matching historical simulation for
// each failed recording. Only the pilot after the handover is from this PR.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { makePilot } from '../dev/headless/route-driver.ts';

const [worktree, source, out] = process.argv.slice(2);
assert(worktree && source && out, 'Pass the original worktree, failed JSON and output');
const load = (name) => import(pathToFileURL(resolve(worktree, name + '.ts')).href);
const { CitySimulation } = await load('src/core/index');
const { PHILLY_GRAPH, PHILLY_CITY_PACK, PHILLY_WORLD_LAYOUT } = await load('src/data/philly-city');
const { computeAnchorRoute } = await load('src/navigation/index');
const { ContinuousRun } = await load('dev/headless/continuous');
const { makeInput } = await load('dev/headless/scenarios');
const { sourceRevision } = await load('dev/headless/revision');
const r = JSON.parse(readFileSync(source, 'utf8'));
const id = r.id,
  long = !!r.rides;
const first = { 0: 431280, 3: 401760, 20: 864120, 844: 5040, 1335: 7344, 540: 11760, 1406: 3072 }[
  id
];
assert(Number.isInteger(first));
assert.equal(sourceRevision(), r.commit);
const failure = r.failure ?? r.rides.at(-1).failure;
assert(failure.tick > first && !r.passed);
const a = r.assignment,
  call = r.calls.at(-1);
const route = computeAnchorRoute(PHILLY_GRAPH, call.pickupAnchorId, call.dropoffAnchorId);
const budget = long ? 72000 : Math.round(120 * (90 + route.totalDistanceM / 6));
const digest = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex');

async function replay(fix) {
  const city = await CitySimulation.create({
    layout: PHILLY_WORLD_LAYOUT,
    roadGraph: PHILLY_GRAPH,
    cityPack: PHILLY_CITY_PACK,
    autoCycleTime: long,
    autoTroubles: true,
    timeOfDay: a?.timeOfDay ?? 'midday',
    seed: r.seed,
    presetId: r.presetId ?? a?.presetId ?? 'ff_compact',
    drivingMode: a?.drivingMode ?? 'Comfort',
    upgrades: a?.upgrades,
  });
  const reversals = [],
    pilot = makePilot(reversals);
  let index = 0,
    handover,
    contacts = 0;
  city.sim.eventBus.subscribe((e) => {
    if (e.type === 'collision' && e.tick > first) contacts++;
  });
  const run = new ContinuousRun(city, long ? undefined : r.pickupAnchorId, (c) => {
    const v = c.getVehicleSnapshot(),
      t = v.tick;
    if (t === first)
      handover = {
        tick: t,
        position: { ...v.position },
        speed: v.speedMs,
        collisions: v.totalCollisions,
        phase: c.dispatch.getPhase(),
      };
    if (fix && t >= first) return pilot(c);
    while (index + 1 < r.inputs.length && r.inputs[index + 1][0] <= t) index++;
    const [, gas, brake, turn] = r.inputs[index];
    return makeInput(gas, brake, turn, 0, false);
  });
  try {
    let result;
    for (let n = 0; n < r.calls.length; n++) {
      result = run.ride(long ? undefined : call, budget);
      if (n < r.calls.length - 1) assert(result.passed);
    }
    const evidence = run.evidence();
    assert(handover);
    assert.deepEqual(evidence.calls, r.calls);
    if (fix) {
      assert(result.passed);
      assert.deepEqual(reversals, []);
      assert.equal(contacts, 0);
    } else {
      assert.deepEqual(result.failure, failure);
      assert.deepEqual(evidence.position, r.position);
      assert.equal(digest(evidence.inputs), digest(r.inputs));
    }
    return {
      handover,
      ticks: result.elapsedTicks,
      position: evidence.position,
      contacts,
      reversals,
      passed: result.passed,
    };
  } finally {
    run.dispose();
  }
}
const before = await replay(false),
  after = await replay(true);
assert.deepEqual(before.handover, after.handover);
const inputs = r.inputs.slice(r.inputs.findLastIndex((x) => x[0] <= first));
const data = {
  commit: r.commit,
  id,
  seed: r.seed,
  assignment: a,
  presetId: r.presetId,
  call,
  budget,
  failure,
  before,
  after,
  inputs,
  fullTape: digest(r.inputs),
};
writeFileSync(out, gzipSync(JSON.stringify(data)));
console.log(id, failure.reason, before.contacts, after.ticks, after.contacts, inputs.length);
