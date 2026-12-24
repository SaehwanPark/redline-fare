import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { CitySimulation } from '../../src/core';
import { PHILLY_GRAPH, PHILLY_WORLD_LAYOUT as city } from '../../src/data/philly-city';
import { VEHICLE_PRESET_ORDER, type NpcProxyTransform } from '../../src/shared';
import { buildSpatialChunks } from '../../src/shared/city-pack';
import type { WallDef, WorldLayout } from '../../src/shared/world-layout';
import { drive, stageApproach } from './route-driver';
import { makeInput } from './scenarios';

const seed = 20261219;
const gas = makeInput(1),
  idle = makeInput();
const signals = ['ew_2_4_1_f', 'ew_3_4_0_r', 'ns_3_3_1_f', 'ns_3_4_0_r', 'ew_3_3_1_f'];

// Board a real passenger. The runs below only reset the car and step the
// physics clock, leaving the dispatch subscriber and its penalty count live.
async function passenger(layout: WorldLayout) {
  const run = await CitySimulation.create({
    layout,
    roadGraph: PHILLY_GRAPH,
    presetId: 'ff_compact',
    seed,
    autoTroubles: false,
    autoCycleTime: false,
  });
  const pickupAnchorId = 'anc_cc_market_w';
  stageApproach(run, pickupAnchorId);
  assert(
    run.spawnCall({
      pickupAnchorId,
      dropoffAnchorId: 'anc_oc_5th_cobble',
      tier: 'standard_vip',
      autoAccept: true,
    }),
  );
  for (let i = 0; i < 1200 && run.dispatch.getPhase() !== 'to_dropoff'; i++) run.step(drive(run));
  assert.equal(run.dispatch.getPhase(), 'to_dropoff');
  run.sim.syncNpcProxies([]);
  return run;
}

function hit(test: CitySimulation, wall: WallDef, run: number, offset = 0, limit = 3000) {
  const sim = test.sim,
    v = sim.getSnapshot();
  sim.teleportToPose(wall.centerX + offset, wall.centerZ + run, 0);
  const start = v.position.y;
  const { halfWidthM, halfLengthM } = sim.getPreset();
  const outside = Math.abs(offset) > halfWidthM + wall.halfWidthX;
  let before = 0,
    after = 0,
    peak = 0,
    count = 0,
    first = -1,
    rise = 0,
    up = 1,
    minZ = Infinity;
  const initial = v.destructiblesHit;
  const charges = test.dispatch.getSnapshot().collisionsDuringRide;
  const impacts: string[] = [];
  const off = sim.eventBus.subscribe((e) => {
    if (e.type !== 'collision') return;
    impacts.push(e.targetId ?? e.targetKind);
    if (e.targetId === wall.id) {
      count++;
      peak = Math.max(peak, e.impulseNs);
    }
  });
  for (let i = 0; i < limit; i++) {
    const speed = v.speedKmh;
    sim.step(gas);
    // On a miss, sample when the bumper reaches the same longitudinal plane.
    if (
      (count || (outside && v.position.z - wall.centerZ <= halfLengthM + wall.halfWidthX)) &&
      first < 0
    ) {
      before = speed;
      after = v.speedKmh;
      first = i;
    }
    rise = Math.max(rise, v.position.y - start);
    up = Math.min(up, v.uprightDot);
    minZ = Math.min(minZ, v.position.z - wall.centerZ);
    if ((count && i - first >= 180 && first >= 0) || minZ < -12) break;
  }
  off();
  const penalties = test.dispatch.getSnapshot().collisionsDuringRide - charges;
  return {
    id: wall.id,
    before,
    after,
    peak,
    count,
    rise,
    up,
    minZ,
    broken: v.destructiblesHit - initial,
    penalties,
    impacts,
  };
}

function recovery(test: CitySimulation, wall: WallDef) {
  const sim = test.sim,
    v = sim.getSnapshot();
  const x = wall.centerX;
  const fallen = () => v.poles!.fallen.some((p) => p.id === wall.id);
  assert(fallen());
  // Leave the 3x3 neighborhood and immediately re-enter. Toggle alone
  // cannot resurrect a disabled body, even during a second crossing.
  sim.teleportToPose(x, 550, 0);
  sim.step(idle);
  const second = hit(test, wall, 8);
  assert(second.minZ < -12 && !second.count && !second.penalties && !second.broken);
  sim.teleportToPose(x, 45, 0);
  for (let i = 0; i < 800; i++) sim.step(idle);
  assert(fallen(), 'restored in view');
  sim.teleportToPose(x, -4, 0);
  for (let i = 0; i < 200; i++) sim.step(idle);
  assert(fallen(), 'restored beside car');
  // The driver can leave a wreck at the base. Watch it outside the
  // view while the chunk is still active, then release the footprint.
  sim.teleportToPose(x, -42, 0);
  const blocker: NpcProxyTransform = {
    active: true,
    id: 0,
    mode: 'math',
    x,
    y: 0.75,
    z: wall.centerZ,
    yawRad: 0.3,
    halfLengthM: 2.3,
    halfWidthM: 0.97,
    halfHeightM: 0.75,
  };
  const occupancy = [];
  for (const mode of ['math', 'kinematic', 'dynamic'] as const) {
    blocker.mode = mode;
    for (let i = 0; i < 160; i++) {
      sim.syncNpcProxies([blocker]);
      sim.step(idle);
      assert(fallen(), 'restored inside ' + mode + ' traffic');
    }
    const shift = Math.hypot(blocker.x - x, blocker.z - wall.centerZ);
    assert(shift < 0.1);
    occupancy.push({ mode, shift });
  }
  sim.syncNpcProxies([]);
  sim.teleportToPose(x, -550, 0);
  for (let i = 0; i < 200; i++) sim.step(idle);
  assert(!fallen(), 'failed to restore out of view');
  const restored = hit(test, wall, 8);
  assert(restored.count === 1 && restored.penalties === 1 && !restored.broken && restored.minZ > 2);
  return { second, occupancy, restored };
}

function approachDistance(test: CitySimulation, speed: number) {
  const track = test.sim,
    v = track.getSnapshot();
  track.reset(seed);
  track.teleportToPose(0, 800, 0);
  for (let t = 0; t < 4000 && v.speedKmh < speed; t++) track.step(gas);
  assert(v.speedKmh >= speed);
  return 800 - v.position.z + track.getPreset().halfLengthM;
}

function thresholds(test: CitySimulation, walls: WallDef[]) {
  const boundary = [];
  for (const preset of VEHICLE_PRESET_ORDER) {
    test.sim.reset(seed, preset);
    const { massKg, halfWidthM } = test.sim.getPreset();
    const threshold = (13500 / massKg) * 3.6;
    for (const delta of [-1, 1]) {
      const speed = threshold + delta;
      const run = approachDistance(test, speed);
      for (const wall of walls) {
        if (wall.yawRad) continue;
        for (const offset of delta > 0 ? [0, halfWidthM + 0.04] : [0]) {
          test.sim.reset(seed);
          const r = hit(test, wall, run + wall.halfWidthX, offset);
          boundary.push({ preset, massKg, threshold, speed, offset, ...r });
          assert.deepEqual(r.impacts, [wall.id]);
          assert.equal(r.penalties, 1);
          assert(Math.abs(r.before - speed) < 0.85 && r.up > 0.98);
          assert.equal(
            r.broken,
            Number(delta > 0 && offset === 0),
            JSON.stringify(boundary.at(-1)),
          );
        }
      }
    }
  }
  return boundary;
}

export async function poles() {
  const map = await passenger(city);
  const street = [];
  const props = [];
  try {
    for (const id of [
      ...signals.map((e) => 'signal_' + e),
      'lamp_0',
      'lamp_1',
      'lamp_2',
      'lamp_3',
      'lamp_4',
      'lamp_5',
      'lamp_100',
    ]) {
      const wall = city.walls.find((w) => w.id === id)!;
      if (wall.fixture === 'signal') {
        const e = PHILLY_GRAPH.edgeById.get(id.slice('signal_'.length))!;
        assert.equal(wall.centerX, e.endX + e.rightX * (e.roadHalfWidthM + 1.2));
        assert.equal(wall.centerZ, e.endZ + e.rightZ * (e.roadHalfWidthM + 1.2));
      }
      map.sim.reset(seed);
      const r = hit(map, wall, 8, 0, 280);
      street.push(r);
      assert.deepEqual(r.impacts, [id]);
      assert(r.penalties === 1 && r.minZ > 2 && !r.broken && r.up > 0.98);
    }
    // Sustained throttle may produce several solver impulses. Reposition
    // for a second approach without resetting the simulation or the fare.
    for (const id of ['tree_0', 'bench_0']) {
      const wall = city.walls.find((w) => w.id === id)!;
      map.sim.reset(seed);
      for (let i = 0; i < 2; i++) {
        const r = hit(map, wall, 8, 0, 360);
        props.push(r);
        assert.deepEqual(r.impacts, [id]);
        assert(r.penalties === 1 && r.minZ > 2 && !r.broken);
      }
    }
  } finally {
    map.dispose();
  }
  // Place each base across z=0, a 200 m chunk seam. Rotate the entire
  // assembly by 45° for the oblique run. No collider under the arm.
  const walls = ['lamp', 'signal'].flatMap((kind, k) =>
    [0, Math.PI / 4].map((yawRad, i) => ({
      ...city.walls.find((w) => w.fixture === kind)!,
      centerX: 40 + 100 * k + 40 * i,
      centerZ: 0,
      yawRad,
      id: kind + '_' + i,
    })),
  );
  const chunks = buildSpatialChunks(1000, 200, PHILLY_GRAPH, [], walls, [], [], [], []);
  // These isolated runways have no Philadelphia streets or lane boundaries.
  const { street: cityStreets, ...runway } = city;
  assert(cityStreets);
  const test = await passenger({
    ...runway,
    ...chunks,
    buildings: [],
    landmarks: [],
    cones: [],
    walls,
    curbs: [],
    potholes: [],
    surfacePads: [],
  });
  const track = test.sim,
    rows = [],
    returns = [];
  let boundary;
  try {
    const { halfWidthM } = track.getPreset();
    for (const speed of [10, 25, 70, 120]) {
      const run = approachDistance(test, speed);
      for (const wall of walls) {
        for (const offset of wall.yawRad
          ? [0]
          : [0, -halfWidthM - 0.04, halfWidthM + 0.04, halfWidthM + 0.35, -halfWidthM - 0.35]) {
          track.reset(seed);
          const r = hit(test, wall, run + wall.halfWidthX, offset);
          rows.push({ speed, offset, yaw: wall.yawRad, ...r });
          const contact = Math.abs(offset) < halfWidthM + wall.halfWidthX;
          const broken = contact && speed >= 70;
          assert.deepEqual(r.impacts, contact ? [wall.id] : []);
          assert.equal(r.penalties, Number(contact));
          assert.equal(r.broken, Number(broken));
          assert(r.rise < 0.25 && r.up > 0.98);
          assert(Math.abs(r.before - speed) < 1);
          if (contact) assert(r.after < r.before && r.peak > 1000);
          if (broken || !contact) assert(r.minZ < -12);
          else if (offset === 0) assert(r.minZ > 2);
          if (broken && offset === 0 && !wall.yawRad) returns.push(recovery(test, wall));
        }
      }
    }
    boundary = thresholds(test, walls);
  } finally {
    test.dispose();
  }
  mkdirSync('artifacts', { recursive: true });
  writeFileSync(
    'artifacts/poles.json',
    JSON.stringify({ street, props, rows, returns, boundary }, null, 2),
  );
  console.log({
    cityPoles: street.length,
    props: props.length,
    track: rows.length,
    broken: rows.filter((r) => r.broken).length,
    returns: returns.length,
    boundary: boundary.length,
  });
}
