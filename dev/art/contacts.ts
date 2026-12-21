import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { Vector3, Triangle } from 'three';
import { HeadlessSimulation } from '../../src/core/simulation';
import { PHILLY_WORLD_LAYOUT as city, PHILLY_GRAPH } from '../../src/data/philly-city';
import { buildSpatialChunks } from '../../src/shared/city-pack';
import { VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import {
  circuitLayout,
  parseTrack,
  type Track,
  type Station,
} from '../../src/shared/circuit/track';
import { edge, rise } from '../../src/shared/circuit/ribbon';
import type { WallDef } from '../../src/shared/world-layout';
import type { Vec3, VehicleSnapshot } from '../../src/shared/types';
import { fixture } from '../../src/shared/street-layout';
import { makeInput } from '../headless/scenarios';

const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/contacts';
mkdirSync(dir, { recursive: true });
const seed = 71;
const coast = makeInput();
function sample(v: Readonly<VehicleSnapshot>) {
  return {
    tick: v.tick,
    speed: v.speedKmh,
    p: { ...v.position },
    rotation: { ...v.rotation },
    omega: { ...v.angularVelocity },
    pitch: v.weightTransfer.pitchRad,
    roll: v.weightTransfer.rollRad,
    impulse: v.lastImpulseNs,
    wheels: v.wheels.map((w) => [
      w.grounded,
      w.surface,
      w.normalLoadN,
      w.slipAngleRad,
      w.slipRatio,
      w.suspensionLength,
    ]),
  };
}
function roadPoint(p: Station, band: number) {
  const r = edge(p, band);
  return new Vector3(p.x + r * p.rx, p.y + rise(p, band), p.z + r * p.rz);
}
function railError(track: Track, index: number, side: number, contact: Vec3) {
  const target = new Vector3().copy(contact),
    closest = new Vector3();
  let min = Infinity;
  for (let i = index - 6; i <= index + 6; i++) {
    const a = track.points[i]!,
      b = track.points[i + 1]!;
    const low = side < 0 ? -5 : 4;
    const l = roadPoint(a, low),
      r = roadPoint(a, low + 1),
      u = roadPoint(b, low + 1),
      v = roadPoint(b, low);
    for (const tri of [new Triangle(l, r, u), new Triangle(l, u, v)])
      min = Math.min(min, tri.closestPointToPoint(target, closest).distanceTo(target));
  }
  return min;
}
function incident(
  sim: HeadlessSimulation,
  speed: number,
  dx: number,
  dz: number,
  kind: string,
  offset: number,
  track?: Track,
  index = 0,
  side = 1,
) {
  const rig = sim['rig'],
    chassis = rig['chassisCollider'],
    world = rig['world'];
  rig['chassisBody'].setLinvel({ x: speed * dx, y: 0, z: speed * dz }, true);
  const v = sim.getSnapshot();
  const start = sample(v);
  const obstacles = Array.from(rig['colliderMeta'])
    .filter(([, m]) => m.kind === 'wall')
    .map(([h]) => world.getCollider(h))
    .filter((c) => c.parent()?.isEnabled());
  let curbHeight: number | null = null;
  let before = start,
    hit: ReturnType<typeof sample> | null = null,
    point: Vec3 | null = null,
    gap = Infinity,
    rise = 0;
  for (let i = 0; i < Math.ceil((10 / speed) * 120) + 12; i++) {
    if (!hit) {
      before = sample(v);
      for (const other of obstacles) {
        const c = chassis.contactCollider(other, 0.6);
        if (c && c.distance < gap) {
          gap = c.distance;
          point = { ...c.point2 };
        }
      }
    }
    sim.step(coast);
    rise = Math.max(rise, v.position.y - start.p.y);
    if (!hit && kind === 'curb') {
      const radius = sim.getPreset().wheelRadiusM;
      const wheel = v.wheels.find((w) => w.grounded && w.worldPos.y > radius + 0.07);
      if (wheel) {
        curbHeight = wheel.worldPos.y - radius;
        point = { ...wheel.worldPos, y: curbHeight };
      }
    }
    if (!hit && (v.totalCollisions || curbHeight !== null)) hit = sample(v);
    if (hit && v.tick - hit.tick >= 18) break;
  }
  const error = point && track ? railError(track, index, side, point) : null;
  return {
    kind,
    car: v.presetId,
    speed,
    dx,
    dz,
    offset,
    index,
    side,
    start,
    before,
    hit,
    after: sample(v),
    count: v.totalCollisions,
    broken: v.destructiblesHit,
    point,
    gap,
    error,
    rise,
  };
}
type Row = ReturnType<typeof incident>;
async function street() {
  const rows: Row[] = [];
  for (const kind of ['tree', 'lamp', 'signal', 'bench', 'rail', 'wall', 'curb']) {
    const wall: WallDef = {
      ...(kind === 'curb'
        ? city.curbs[0]!
        : city.walls.find((w) =>
            kind === 'wall' ? !w.fixture && w.halfWidthX === 1 : w.fixture === kind,
          )!),
      centerX: 0,
      centerZ: 0,
      yawRad: 0,
    };
    const walls = kind === 'curb' ? [] : [wall],
      curbs = kind === 'curb' ? [wall] : [];
    const chunks = buildSpatialChunks(1000, 200, PHILLY_GRAPH, [], walls, curbs, [], [], []);
    const sim = await HeadlessSimulation.create({
      seed,
      layout: {
        ...city,
        ...chunks,
        buildings: [],
        landmarks: [],
        cones: [],
        walls,
        curbs,
        potholes: [],
        surfacePads: [],
      },
    });
    try {
      for (const car of VEHICLE_PRESET_ORDER)
        for (const speed of [5, 34])
          for (const side of [-1, 1])
            for (const angle of [0, 0.55, Math.PI / 2]) {
              sim.reset(seed, car);
              const dx = -side * Math.cos(angle),
                dz = -Math.sin(angle);
              const offset =
                angle === Math.PI / 2 ? wall.halfWidthX + sim.getPreset().halfWidthM + 0.14 : 0;
              sim.teleportToPose(-dx * 5 + side * offset, -dz * 5, Math.atan2(-dx, -dz));
              const row = incident(sim, speed, dx, dz, kind, offset, undefined, 0, side);
              const p = row.point;
              if (kind === 'curb' && p) row.error = Math.abs(p.y - wall.heightM);
              else if (p) {
                const shaft =
                  kind === 'signal' ? fixture.signalShaft : kind === 'lamp' ? fixture.lampShaft : 0;
                const half = shaft && p.y > wall.heightM + 1e-5 ? shaft / 2 : 0;
                row.error =
                  kind === 'tree'
                    ? Math.abs(Math.hypot(p.x, p.z) - wall.halfWidthX)
                    : Math.abs(
                        Math.max(
                          Math.abs(p.x) - (half || wall.halfWidthX),
                          Math.abs(p.z) - (half || wall.halfLengthZ),
                        ),
                      );
              }
              rows.push(row);
            }
    } finally {
      sim.dispose();
    }
  }
  return rows;
}
async function barriers(id: string) {
  const track = parseTrack(JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')), id);
  const rows: Row[] = [];
  const { points } = track;
  // Choose a straight rail across a 200 m tile seam, with room for a parallel pass.
  const candidates = points
    .map((p, i) => ({ p, i }))
    .filter(
      ({ p, i }) =>
        i > 10 &&
        i < points.length - 10 &&
        ['x', 'z'].some((axis) =>
          axis === 'x'
            ? Math.floor(p.x / 200) !== Math.floor(points[i + 1]!.x / 200)
            : Math.floor(p.z / 200) !== Math.floor(points[i + 1]!.z / 200),
        ),
    );
  const score = (i: number) => {
    const p = points[i]!;
    let sum = Math.abs(p.grade) + Math.abs(p.bank);
    for (let j = i - 5; j <= i + 5; j++) {
      const q = points[j]!;
      sum +=
        Math.hypot(p.rx - q.rx, p.rz - q.rz) +
        Math.abs(p.runoff - q.runoff) +
        Math.abs(p.left - q.left) +
        Math.abs(p.right - q.right);
    }
    return sum;
  };
  const { p, i } = candidates.sort((a, b) => score(a.i) - score(b.i))[0]!;
  const sim = await HeadlessSimulation.create({ layout: circuitLayout(track, i), seed });
  try {
    for (const car of VEHICLE_PRESET_ORDER)
      for (const speed of [5, 34])
        for (const side of [-1, 1])
          for (const angle of [0, 0.65, 1.25, Math.PI / 2]) {
            sim.reset(seed, car);
            const rig = sim['rig'];
            const dx = side * p.rx * Math.cos(angle) + p.rz * Math.sin(angle),
              dz = side * p.rz * Math.cos(angle) - p.rx * Math.sin(angle);
            const offset = angle === Math.PI / 2 ? sim.getPreset().halfWidthM + 0.35 : 0;
            const r = edge(p, side * 4) - side * offset;
            const x = p.x + p.rx * r - dx * 8,
              z = p.z + p.rz * r - dz * 8;
            sim.teleportToPose(x, z, Math.atan2(-dx, -dz));
            const body = rig['chassisBody'],
              y =
                body.translation().y +
                p.y +
                p.bank * (r - side * Math.cos(angle) * 8) -
                p.grade * 8 * Math.sin(angle);
            body.setTranslation({ x, y, z }, true);
            rig['world'].propagateModifiedBodyPositionsToColliders();
            rig['terrain']!.center.index = i;
            rig['terrain']!.update(x, z);
            Object.assign(rig.snapshot.position, { x, y, z });
            rows.push(incident(sim, speed, dx, dz, id, offset, track, i, side));
          }
  } finally {
    sim.dispose();
  }
  return rows;
}
const run = async () => [
  ...(await street()),
  ...(await barriers('gp')),
  ...(await barriers('north')),
  ...(await barriers('south')),
];
const rows = await run();
assert.equal(rows.length, 1056);
assert(JSON.stringify(rows) === JSON.stringify(await run()), 'non-repeatable contact');

writeFileSync(join(dir, 'impacts.json.gz'), gzipSync(JSON.stringify(rows)));
for (const kind of new Set(rows.map((r) => r.kind))) {
  const group = rows.filter((r) => r.kind === kind);
  const issues = group.filter((r) =>
    r.offset ? !!r.hit : !r.hit || r.error === null || r.error > 0.002,
  );
  console.log(
    kind,
    group.length,
    issues.length,
    Math.max(...group.map((r) => r.error ?? 0)),
    issues
      .slice(0, 2)
      .map((r) => [r.car, r.speed, r.side, r.dx, r.gap, r.point, r.hit?.tick, r.count]),
  );
  assert.equal(issues.length, 0, kind);
}
