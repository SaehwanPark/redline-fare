import { makePilot } from './route-driver';
import { keyThrottle } from '../../src/input/key-throttle';
import { sourceRevision } from './revision';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { CitySimulation } from '../../src/core';
import { PHILLY_GRAPH, PHILLY_WORLD_LAYOUT, PHILLY_CITY_PACK } from '../../src/data/philly-city';
import { MINI_CITY_GRAPH, MINI_CITY_WORLD_LAYOUT } from '../../src/data/mini-city';
import {
  applyUpgradeLoadout,
  createInitialProgression,
  parseProgressionState,
  VEHICLE_PRESETS,
  VEHICLE_ECONOMY_CATALOG,
  UPGRADE_CATALOG,
  type PassengerTier,
  type ProgressionState,
} from '../../src/shared';
import { makeInput, detectSnapshotAnomalies } from './scenarios';
import { ContinuousRun, type Trip } from './continuous';

const commit = sourceRevision();
const log: (ReturnType<ContinuousRun['ride']> & { label: string; seed: number })[] = [];
const mini = [
  ['anc_market_w', 'anc_3rd_oldcity'],
  ['anc_chestnut_cobble', 'anc_15th_trolley'],
  ['anc_south_st', 'anc_11th_chinatown'],
] as const;
const loop = [
  ['anc_cc_market_w', 'anc_oc_5th_cobble'],
  ['anc_oc_south_east', 'anc_cc_city_hall_n'],
  ['anc_pk_art_museum', 'anc_oc_3rd_elfreth'],
  ['anc_oc_chestnut_e', 'anc_pk_20th_rittenhouse'],
] as const;

mkdirSync('artifacts', { recursive: true });
function check(run: ContinuousRun, trip: Trip, label: string) {
  const result = run.ride(trip);
  log.push({ label, seed: run.seed, ...result });
  console.log(
    label,
    result.callId,
    result.elapsedTicks,
    result.report?.totalPayout,
    result.failure,
  );
  if (!result.passed)
    writeFileSync(
      'artifacts/' + label + '.json',
      JSON.stringify({ commit, ...result, ...run.evidence() }),
    );
  assert(result.passed && result.report);
  return result.report.totalPayout;
}

async function consecutive(seed: number, tier: PassengerTier) {
  const city = await CitySimulation.create({
    roadGraph: MINI_CITY_GRAPH,
    layout: MINI_CITY_WORLD_LAYOUT,
    seed,
    presetId: 'ff_compact',
    timeOfDay: tier === 'thrill' ? 'late_night' : 'midday',
    drivingMode: tier === 'thrill' ? 'Sport' : 'Comfort',
  });
  const run = new ContinuousRun(city, mini[0][0], makePilot([]));
  try {
    for (const [pickupAnchorId, dropoffAnchorId] of mini)
      check(run, { pickupAnchorId, dropoffAnchorId, tier }, tier + seed);
  } finally {
    run.dispose();
  }
}

function start(startingProgression: ProgressionState) {
  return CitySimulation.create({
    roadGraph: PHILLY_GRAPH,
    cityPack: PHILLY_CITY_PACK,
    layout: PHILLY_WORLD_LAYOUT,
    startingProgression,
    seed: 20261219,
    timeOfDay: 'midday',
    drivingMode: 'Comfort',
    autoTroubles: true,
    autoCycleTime: true,
  });
}

function verifyGarage(city: CitySimulation) {
  const state = city.getProgression();
  const id = state.activeVehicleId;
  const expected = applyUpgradeLoadout(VEHICLE_PRESETS[id], state.upgradesByVehicle[id]);
  assert.deepEqual(city.sim.getPreset(), expected.preset);
  assert.deepEqual(city.getComfortMetrics(), expected.comfort);
}

// This separate physics comparison never contributes to continuous trip counts.
// Start on the same road without NPCs and replay identical 120 Hz inputs.
function sampleGarage(city: CitySimulation) {
  verifyGarage(city);
  const anchor = PHILLY_GRAPH.anchorById.get('anc_cc_market_w')!;
  city.sim.teleportToPose(anchor.pos.x, anchor.pos.z, anchor.yawRad);
  const samples = [];
  for (let tick = 0; tick < 480; tick++) {
    const throttle = tick < 300 ? 0.85 : 0;
    const steer = tick < 180 ? 0 : tick < 240 ? 0.25 : tick < 330 ? -0.25 : 0;
    city.sim.step(makeInput(throttle, tick >= 360 ? 0.8 : 0, steer));
    const v = city.getVehicleSnapshot();
    assert.equal(detectSnapshotAnomalies(v).length, 0);
    if (tick % 30 === 29)
      samples.push([tick + 1, v.speedMs, v.yawRateRadS, v.position.x, v.position.z]);
  }
  return samples;
}

async function compareGarage(beforePurchase: ProgressionState) {
  const city = await start(beforePurchase);
  try {
    const ff = sampleGarage(city);
    assert(city.buyOrSelectVehicle('rr_classic'));
    const rr = sampleGarage(city);
    assert.notDeepEqual(rr, ff);
    assert(city.buyOrSelectVehicle('ff_compact'));
    assert.deepEqual(sampleGarage(city), ff);
    const state = parseProgressionState(JSON.parse(JSON.stringify(city.getProgression())));
    assert(state);
    const reload = await start(state);
    try {
      assert.deepEqual(sampleGarage(reload), ff);
      assert(reload.buyOrSelectVehicle('rr_classic'));
      assert.deepEqual(sampleGarage(reload), rr);
    } finally {
      reload.dispose();
    }
    writeFileSync('artifacts/garage-comparison.json', JSON.stringify({ commit, ff, rr }, null, 2));
  } finally {
    city.dispose();
  }
}

// Optional replay of the original purchases and entire approach to a
// failed trip. Reuse the same driver, city, time and settlement assertions.
const source = process.argv.indexOf('--retry');
type Failed = ReturnType<ContinuousRun['ride']> &
  Omit<ReturnType<ContinuousRun['evidence']>, 'inputs'> & {
    inputs: [number, number, number, number][];
  };
const retry: Failed | undefined =
  source < 0 ? undefined : JSON.parse(readFileSync(process.argv[source + 1]!, 'utf8'));
const handover = retry ? retry.failure!.tick - retry.elapsedTicks : 0;
let cursor = 0;
async function economy() {
  const city = await start({ ...createInitialProgression('ff_compact', 0), license: 'issued' });
  // Use the same pedal envelope before and after buying the turbo. The
  // route pilot can always ask for less power to follow traffic or stop.
  const pilot = makePilot([]);
  let stoppedTicks = 0;
  let pedal = 0;
  const run = new ContinuousRun(city, loop[0][0], (current) => {
    const input = pilot(current);
    const v = current.getVehicleSnapshot();
    // The speed controller applies a small rolling bias. Release the key
    // after a sustained straight wait so we don't creep into turning traffic.
    stoppedTicks =
      Math.abs(input.steer) < 0.1 && v.speedMs < 0.5 && input.throttle < 0.2 ? stoppedTicks + 1 : 0;
    if (retry && v.tick < handover) {
      while (cursor + 1 < retry.inputs.length && retry.inputs[cursor + 1]![0] <= v.tick) cursor++;
      const [, gas, brake, steer] = retry.inputs[cursor]!;
      pedal = gas;
      return makeInput(gas, brake, steer, 0, false);
    }
    pedal = stoppedTicks >= 180 ? 0 : Math.min(input.throttle, keyThrottle(pedal, v, input.steer));
    input.throttle = pedal;
    return input;
  });
  let income = 0,
    spent = 0;
  let state: ProgressionState;
  let beforePurchase: ProgressionState;
  const price = VEHICLE_ECONOMY_CATALOG.rr_classic.price;
  const cost = UPGRADE_CATALOG.turbo[1].cost;
  try {
    for (let i = 0; i < 60 && income - spent < price; i++) {
      const [pickupAnchorId, dropoffAnchorId] = loop[i % loop.length]!;
      const last = retry && i === retry.calls.length - 1;
      if (last) {
        const v = city.getVehicleSnapshot();
        assert.equal(v.tick, handover);
        assert.equal(v.totalCollisions, 0);
        assert.equal(city.sim.getSeed(), retry.seed);
        assert.deepEqual(
          run.evidence().inputs,
          retry.inputs.filter((r) => r[0] < handover),
        );
        assert.deepEqual(run.evidence().calls, retry.calls.slice(0, -1));
        assert.equal(city.getProgression().wallet, retry.progression.wallet);
      }
      income += check(run, { pickupAnchorId, dropoffAnchorId, tier: 'standard_vip' }, 'economy');
      if (last) {
        assert.deepEqual(run.evidence().calls, retry.calls);
        assert.equal(city.getVehicleSnapshot().totalCollisions, 0);
        writeFileSync(
          'artifacts/economy-retry.json',
          JSON.stringify({
            handover,
            result: log.at(-1),
            position: city.getVehicleSnapshot().position,
          }),
        );
      }
      if (!spent && income >= cost) {
        assert(city.buyUpgrade('turbo'));
        spent += cost;
        verifyGarage(city);
      }
      assert.equal(city.getProgression().wallet, income - spent);
      assert.equal(city.getProgression().completedCalls, i + 1);
      assert.equal(city.getProgression().totalEarnings, income);
    }
    assert.equal(spent, cost);
    beforePurchase = city.getProgression();
    writeFileSync('artifacts/before-rr.json', JSON.stringify(beforePurchase));
    assert(city.buyOrSelectVehicle('rr_classic'));
    spent += price;
    verifyGarage(city);
    assert(city.buyOrSelectVehicle('ff_compact'));
    verifyGarage(city);
    assert.equal(city.getProgression().upgradesByVehicle.ff_compact.turbo, 1);
    assert(city.buyOrSelectVehicle('rr_classic'));
    state = city.getProgression();
    assert.equal(state.wallet, income - spent);
  } finally {
    run.dispose();
  }
  await compareGarage(beforePurchase);
  writeFileSync('artifacts/progression.json', JSON.stringify(state));
  const restored = parseProgressionState(JSON.parse(JSON.stringify(state)));
  assert(restored);
  assert.deepEqual(restored, state);
  const next = await start(restored);
  const resumed = new ContinuousRun(next, loop[0][0]);
  try {
    assert.deepEqual(next.getProgression(), state);
    verifyGarage(next);
    const [pickupAnchorId, dropoffAnchorId] = loop[0];
    income += check(resumed, { pickupAnchorId, dropoffAnchorId, tier: 'standard_vip' }, 'resumed');
    assert.equal(next.getProgression().wallet, income - spent);
    assert.equal(next.getProgression().totalEarnings, income);
    assert.equal(next.getProgression().completedCalls, state.completedCalls + 1);
    console.log(next.getProgression());
  } finally {
    resumed.dispose();
  }
}
if (!retry)
  for (const seed of [20261219, 1337, 99999]) {
    for (const tier of ['standard_vip', 'late', 'thrill'] as const) {
      try {
        await consecutive(seed, tier);
      } catch (error) {
        console.error(error);
        process.exitCode = 1;
      }
    }
  }

await economy();
writeFileSync('artifacts/journeys.json', JSON.stringify({ commit, log }, null, 2));
