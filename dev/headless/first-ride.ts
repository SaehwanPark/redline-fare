import assert from 'node:assert/strict';
import { CitySimulation } from '../../src/core';
import { PHILLY_CITY_PACK, PHILLY_GRAPH, PHILLY_WORLD_LAYOUT } from '../../src/data/philly-city';
import { CENTER_SEED } from '../../src/data/skills-course';
import type { ProgressionState } from '../../src/shared/progression';

export function newShift(issued: ProgressionState) {
  assert.equal(issued.license, 'issued');
  return CitySimulation.create({
    seed: CENTER_SEED,
    layout: PHILLY_WORLD_LAYOUT,
    roadGraph: PHILLY_GRAPH,
    cityPack: PHILLY_CITY_PACK,
    startingProgression: issued,
    presetId: issued.activeVehicleId,
    drivingMode: 'Comfort',
    timeOfDay: 'midday',
    autoCycleTime: true,
    autoTroubles: true,
  });
}

export function firstRide(city: CitySimulation) {
  const offer = city.spawnCall({ tier: 'standard_vip', autoAccept: false });
  assert(offer && city.acceptOffer());
  return offer;
}
