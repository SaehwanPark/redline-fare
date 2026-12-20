import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { CitySimulation } from '../../src/core';
import {
  PHILLY_GRAPH as roadGraph,
  PHILLY_CITY_PACK as cityPack,
  PHILLY_WORLD_LAYOUT as layout,
} from '../../src/data/philly-city';
import { FIXED_DT, TIME_STAGE_ORDER, VEHICLE_PRESET_ORDER } from '../../src/shared';
import { SimEventBus } from '../../src/shared/events';
import { SeededRng } from '../../src/shared/math';
import { TrafficManager } from '../../src/traffic';
import { sourceRevision } from './revision';
import { makeInput } from './scenarios';

const revision = sourceRevision();
const rate = 1 / FIXED_DT;
const measure = process.argv.includes('--measure-only');
mkdirSync('artifacts', { recursive: true });

// Keep the real suspension and free roll after accepting the first call.
async function idleAfterAccept() {
  const rows = [];
  const neutral = makeInput();
  const spanSec = 75;
  for (const timeOfDay of TIME_STAGE_ORDER) {
    for (const seed of [0, 1, 1337, 99999, 20261219, 4294967295]) {
      for (const presetId of VEHICLE_PRESET_ORDER) {
        const city = await CitySimulation.create({
          layout,
          roadGraph,
          cityPack,
          presetId,
          seed,
          drivingMode: 'Comfort',
          timeOfDay,
          autoCycleTime: false,
          autoTroubles: true,
        });
        const v = city.getVehicleSnapshot();
        const start = { ...v.position };
        const hits: { tick: number; impulse: number; kind: string }[] = [];
        const stop = city.sim.eventBus.subscribe((e) => {
          if (e.type === 'collision')
            hits.push({ tick: e.tick, impulse: e.impulseNs, kind: e.targetKind });
        });
        try {
          const offer = city.spawnCall({ tier: 'standard_vip', autoAccept: true });
          assert(offer);
          let peakKmh = 0,
            peakDisplacement = 0;
          for (let tick = 0; tick < rate * spanSec; tick++) {
            city.step(neutral);
            peakKmh = Math.max(peakKmh, v.speedKmh);
            peakDisplacement = Math.max(
              peakDisplacement,
              Math.hypot(v.position.x - start.x, v.position.z - start.z),
            );
          }
          assert.equal(city.sim.getPoseRevision(), 0);
          rows.push({
            timeOfDay,
            seed,
            presetId,
            offer,
            peakKmh,
            peakDisplacement,
            hits,
            endSpeed: v.speedKmh,
            final: { ...v.position },
          });
        } finally {
          stop();
          city.dispose();
        }
      }
    }
    console.log(
      timeOfDay,
      rows.length,
      'starts,',
      rows.filter((r) => r.hits.length).length,
      'with collisions',
    );
  }
  writeFileSync(
    'artifacts/parked.json',
    JSON.stringify({ source: revision, spanSec, rate, rows }, null, 2),
  );
  if (!measure) assert.equal(rows.flatMap((r) => r.hits).length, 0);
}

// Traffic only. Hold the player on the road for 150 s, then clear the lane.
// A retired or recycled slot never counts as the original car moving again.
function releaseQueues() {
  const data = [];
  const end = rate * 150;
  const timeout = rate * 30;
  for (let seed = 0; seed < 128; seed++) {
    const traffic = new TrafficManager(roadGraph, new SimEventBus(128));
    const rng = new SeededRng(seed);
    const x = 2.4,
      z = seed % 2 ? 160 : 286.5;
    traffic.reset(rng, 'evening_rush', x, z);
    const pool = traffic['npcs'];
    const previous = pool.map(() => ({ start: 0, generation: 0 }));
    const waits = [];
    for (let tick = 0; tick < end + timeout; tick++) {
      traffic.step(
        FIXED_DT,
        tick,
        tick * FIXED_DT,
        rng,
        tick < end ? x : x + 30,
        z,
        0,
        -1,
        0,
        false,
      );
      if (tick < end && tick % (rate / 4) === 0) {
        for (const car of pool) {
          const p = previous[car.id]!;
          if (
            !car.active ||
            car.archetype === 'double_parked' ||
            car.speedMs > 0.4 ||
            p.generation !== car.generation
          ) {
            p.start = tick;
            p.generation = car.generation;
            continue;
          }
          if (tick - p.start !== rate * 75) continue;
          const leader = pool[car.leaderId];
          waits.push({
            seed,
            tick,
            id: car.id,
            generation: car.generation,
            edge: roadGraph.edges[car.edgeIndex]!.id,
            lane: car.laneIndex,
            x: car.worldX,
            z: car.worldZ,
            gap: leader ? leader.s - car.s - (car.lengthM + leader.lengthM) / 2 : null,
            moved: -1,
            retired: false,
          });
        }
      }
      for (const wait of waits) {
        if (wait.retired || wait.moved >= 0) continue;
        const car = pool[wait.id]!;
        if (!car.active || car.generation !== wait.generation) wait.retired = true;
        else if (Math.hypot(car.worldX - wait.x, car.worldZ - wait.z) >= 1) wait.moved = tick;
      }
    }
    data.push(...waits);
  }
  const latest = Math.max(...data.map((w) => w.moved - end)) / rate;
  console.log(data.length, 'long waits, last restart after', latest, 'seconds');
  writeFileSync(
    'artifacts/released-queue.json',
    JSON.stringify({ revision, end, timeout, rate, data }, null, 2),
  );
  if (!measure) {
    assert(data.some((w) => w.moved > end));
    assert(data.every((w) => !w.retired && w.moved > w.tick));
    assert(data.every((w) => w.gap === null || w.gap >= 0));
  }
}

await idleAfterAccept();
releaseQueues();
