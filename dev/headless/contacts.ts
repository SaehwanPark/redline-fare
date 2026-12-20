import assert from 'node:assert/strict';
import { HeadlessSimulation } from '../../src/core';
import { PHILLY_WORLD_LAYOUT as layout, PHILLY_GRAPH } from '../../src/data/philly-city';
import { buildSpatialChunks } from '../../src/shared/city-pack';
import { poles } from './pole-contacts';
import { sweepPoles } from './pole-sweep';
import { makeInput } from './scenarios';

const seed = 20261219;
const drive = makeInput(1);
const timings: number[] = [];
const transitions: number[] = [];
function approach(sim: HeadlessSimulation, x: number, z: number, run: number, ticks: number) {
  sim.reset(seed);
  sim.teleportToPose(x, z + run, 0);
  const v = sim.getSnapshot();
  const startY = v.position.y;
  let peak = 0,
    impactSpeed = 0,
    minZ = Infinity,
    maxRise = 0,
    minUpright = 1,
    changes = 0;
  for (let i = 0; i < ticks; i++) {
    const speed = v.speedKmh,
      chunk = v.currentChunkCz;
    const start = performance.now();
    sim.step(drive);
    const elapsed = performance.now() - start;
    timings.push(elapsed);
    if (chunk !== v.currentChunkCz) {
      changes++;
      transitions.push(elapsed);
    }
    if (!impactSpeed && v.totalCollisions) impactSpeed = speed;
    peak = Math.max(peak, v.lastImpulseNs);
    minZ = Math.min(minZ, v.position.z - z);
    maxRise = Math.max(maxRise, v.position.y - startY);
    minUpright = Math.min(minUpright, v.uprightDot);
    if (run > 100 && impactSpeed) break;
  }
  return {
    peak,
    impactSpeed,
    minZ,
    maxRise,
    minUpright,
    changes,
    speed: v.speedKmh,
    collisions: v.totalCollisions,
  };
}
const sim = await HeadlessSimulation.create({ layout, seed });
const street = layout.street!;
try {
  for (const list of [street.trees, street.lamps, street.benches]) {
    const [x, , z] = list[0]!.center;
    const r = approach(sim, x, z, 8, 360);
    console.log(r);
    assert.equal(r.collisions, 1);
    assert(r.peak > 1000 && r.minZ > 2 && r.minZ < 3 && r.speed < 1 && r.minUpright > 0.98);
  }
  const curb = layout.curbs.find(
    (c) => Math.abs(Math.cos(c.yawRad)) < 0.001 && c.halfLengthZ > 25,
  )!;
  const r = approach(sim, curb.centerX, curb.centerZ, 8, 270);
  console.log(curb.id, r);
  assert(r.collisions === 0 && r.minZ < -3 && r.maxRise > 0.05 && r.minUpright > 0.98);
  // Cross four real chunk boundaries at speed on the main straight.
  const straight = approach(sim, 2.4, -700, 1500, 3600);
  assert(straight.changes >= 4 && straight.minUpright > 0.98);
  console.log('straight', straight);

  // A rear-end impact with a trunk immediately ahead must still bill the NPC
  // contact once and must not launch the player past the obstruction.
  sim.reset(seed);
  const [x, , z] = street.trees[0]!.center;
  sim.teleportToPose(x, z + 2.6, 0);
  let hits = 0;
  const car = {
    id: 0,
    mode: 'kinematic' as const,
    active: true,
    x,
    y: 0.75,
    z: z + 11,
    yawRad: 0,
    halfWidthM: 0.94,
    halfHeightM: 0.75,
    halfLengthM: 2.15,
  };
  sim.setNpcCollisionHandler((_id, _impulse, exempt) => {
    assert(!exempt);
    hits++;
  });
  for (let i = 0; i < 240; i++) {
    car.z -= 0.08;
    if (!hits) sim.syncNpcProxies([car]);
    sim.step(makeInput());
    assert(sim.getSnapshot().position.z > z + 2 && sim.getSnapshot().uprightDot > 0.95);
  }
  assert.equal(hits, 1);
} finally {
  sim.dispose();
}

// Isolate the exact three shapes on a clear runway. Span a chunk seam
// with each shape and accelerate using the real drivetrain.
const walls = ['tree', 'lamp', 'bench'].map((fixture, i) => ({
  ...street.obstacles.find((item) => item.fixture === fixture)!,
  centerX: 40 + i * 15,
  centerZ: 0,
  yawRad: 0,
}));
const chunks = buildSpatialChunks(1000, 200, PHILLY_GRAPH, [], walls, [], [], [], []);
const track = await HeadlessSimulation.create({
  layout: {
    ...layout,
    ...chunks,
    buildings: [],
    landmarks: [],
    cones: [],
    walls,
    curbs: [],
    potholes: [],
    surfacePads: [],
  },
  seed,
});
try {
  for (const wall of walls) {
    const r = approach(track, wall.centerX, wall.centerZ, 345, 3000);
    console.log(wall.id, r);
    assert(r.impactSpeed >= 120 && r.peak > 10000 && r.minZ > 1.7 && r.changes > 0);
  }
} finally {
  track.dispose();
}
timings.sort((a, b) => a - b);
const p99 = timings[Math.floor(timings.length * 0.99)]!;
console.log({
  ticks: timings.length,
  p95: timings[Math.floor(timings.length * 0.95)],
  p99,
  max: timings.at(-1),
  transitions,
});
assert(p99 < 1000 / 120);

await poles();
if (process.argv.includes('--all-poles')) await sweepPoles();
