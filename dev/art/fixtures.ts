import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { HeadlessSimulation } from '../../src/core/simulation';
import { PHILLY_WORLD_LAYOUT as city, PHILLY_GRAPH as graph } from '../../src/data/philly-city';
import { parkSeat, pole, trunk } from '../../src/renderer/street-fixtures';
import { TrafficSignals } from '../../src/renderer/traffic-signals';
import { NearbyInstances, type Placement } from '../../src/renderer/nearby-instances';
import { VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import { buildSpatialChunks } from '../../src/shared/city-pack';
import type { WallDef } from '../../src/shared/world-layout';
import { makeInput } from '../headless/scenarios';

const seed = 71;
const street = city.street!;
const byCenter = (x: number, z: number) => Math.fround(x) + ',' + Math.fround(z);
const index = new Map(
  city.walls.flatMap((w, i) =>
    w.fixture && w.fixture !== 'rail' && w.fixture !== 'quay' && w.fixture !== 'masonry'
      ? [[byCenter(w.centerX, w.centerZ), i] as const]
      : [],
  ),
);
const kinds = ['tree', 'bench', 'lamp', 'signal'] as const;

function instances(entries: Placement[], geometry: THREE.BufferGeometry) {
  const layer = new NearbyInstances(entries, geometry, new THREE.MeshBasicMaterial(), 32);
  layer.update(0, 0);
  assert.equal(layer.mesh.count, entries.length);
  const matrices = entries.map((_, i) => {
    const matrix = new THREE.Matrix4();
    layer.mesh.getMatrixAt(i, matrix);
    return matrix;
  });
  return { matrices, geometry, dispose: () => layer.dispose() };
}

function signals() {
  const model = new TrafficSignals(graph, new THREE.Group(), false, street.signals);
  const matrices = model['signals'].map((s) =>
    new THREE.Matrix4().fromArray(new Float32Array(s.transform.elements)),
  );
  return { matrices, geometry: model['poles'].geometry, dispose: () => model.dispose() };
}

// Intersect each triangle edge with a horizontal plane through the
// collidable part of the shaft. The housing and arm lie above it.
function cut(geometry: THREE.BufferGeometry, local: THREE.Matrix4, y: number) {
  const pos = geometry.getAttribute('position');
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    box = new THREE.Box3();
  assert(!geometry.index);
  for (let i = 0; i < pos.count; i++) {
    a.fromBufferAttribute(pos, i).applyMatrix4(local);
    b.fromBufferAttribute(pos, i % 3 === 2 ? i - 2 : i + 1).applyMatrix4(local);
    if (a.y < y !== b.y < y) box.expandByPoint(a.lerp(b, (y - a.y) / (b.y - a.y)));
  }
  assert(!box.isEmpty());
  return box;
}

// Compare the Float32 instance and the actual Rapier body in its local
// frame. A cylindrical tree also needs the apothem between adjacent vertices.
async function placements() {
  const sim = await HeadlessSimulation.create({ seed, layout: city });
  const bodies = sim['rig']['chunkManager']['bodies'].walls;
  const layers = {
    tree: instances(street.trees, trunk()),
    bench: instances(street.benches, parkSeat()),
    lamp: instances(street.lamps, pole()),
    signal: signals(),
  };
  const seen = new Set<number>();
  const result = [];
  try {
    for (const kind of kinds) {
      const { geometry, matrices } = layers[kind];
      const pos = geometry.getAttribute('position');
      for (const matrix of matrices) {
        const i = index.get(byCenter(matrix.elements[12], matrix.elements[14]))!;
        assert(i !== undefined && !seen.has(i), kind + ' missing or duplicate');
        seen.add(i);
        const wall = city.walls[i]!,
          body = bodies[i]!;
        assert.equal(wall.fixture, kind);
        assert.equal(body.numColliders(), kind === 'lamp' || kind === 'signal' ? 2 : 1);
        const chunks = city.chunks!.filter((c) => c.wallIndices.includes(i));
        assert(
          chunks.length &&
            chunks.some(
              (c) =>
                wall.centerX >= c.minX &&
                wall.centerX <= c.maxX &&
                wall.centerZ >= c.minZ &&
                wall.centerZ <= c.maxZ,
            ),
          wall.id + ' tile',
        );
        const q = body.rotation(),
          p = body.translation();
        const local = new THREE.Matrix4()
          .compose(
            new THREE.Vector3(p.x, 0, p.z),
            new THREE.Quaternion(q.x, q.y, q.z, q.w).normalize(),
            new THREE.Vector3(1, 1, 1),
          )
          .invert()
          .multiply(matrix);
        const col = body.collider(0),
          base = new THREE.Box3(),
          v = new THREE.Vector3();
        const shaft = body.numColliders() > 1 ? body.collider(1) : null;
        for (let j = 0; j < pos.count; j++) {
          v.fromBufferAttribute(pos, j).applyMatrix4(local);
          if (v.y <= wall.heightM + 0.00001) base.expandByPoint(v);
        }
        let shaftError = 0;
        if (shaft) {
          const half = shaft.halfExtents();
          assert(half);
          for (const at of [wall.heightM + 0.02, wall.heightM + 2 * half.y - 0.02]) {
            const section = cut(layers[kind].geometry, local, at);
            shaftError = Math.max(
              shaftError,
              Math.abs(section.min.x + half.x),
              Math.abs(section.max.x - half.x),
              Math.abs(section.min.z + half.z),
              Math.abs(section.max.z - half.z),
            );
          }
        }
        let error = 0;
        if (kind === 'tree') {
          assert.equal(col.shapeType(), RAPIER.ShapeType.Cylinder);
          const sides = (pos.count - 4) / 6;
          assert(Number.isInteger(sides) && sides > 2);
          error = Math.abs(base.max.y - 2 * col.halfHeight());
          for (let j = 0; j < 2 * sides + 2; j++) {
            v.fromBufferAttribute(pos, j).applyMatrix4(local);
            const radius = Math.hypot(v.x, v.z);
            error = Math.max(
              error,
              Math.abs(radius - col.radius()),
              Math.abs(radius * Math.cos(Math.PI / sides) - col.radius()),
            );
          }
        } else {
          assert.equal(col.shapeType(), RAPIER.ShapeType.Cuboid);
          const ext = col.halfExtents();
          assert(ext);
          error = Math.max(
            shaftError,
            Math.abs(base.min.x + ext.x),
            Math.abs(base.max.x - ext.x),
            Math.abs(base.min.z + ext.z),
            Math.abs(base.max.z - ext.z),
            Math.abs(base.max.y - 2 * ext.y),
          );
        }
        assert(error < 0.002, wall.id + ' offset ' + error);
        result.push({
          kind,
          id: wall.id,
          x: p.x,
          z: p.z,
          tiles: chunks.map((c) => c.index),
          error,
          shaftError,
        });
      }
    }
    assert.equal(seen.size, index.size);
    for (const f of street.flags) {
      const lamp = street.lamps.find((p) => p.poleId === f.poleId)!;
      assert.deepEqual(f.center, lamp.center);
      assert.equal(f.yaw, lamp.yaw);
    }
    return result;
  } finally {
    sim.dispose();
    for (const k of kinds) layers[k].dispose();
  }
}

// Start before the object at signed distance from its support line.
// Positive passes must reach the far side without contact. Negative
// controls ensure the same approach actually reaches the solid.
async function clearance(original: WallDef) {
  const wall = { ...original, centerX: 0, centerZ: 0, yawRad: 0.407 };
  const walls = [wall];
  const chunks = buildSpatialChunks(1000, 200, graph, [], walls, [], [], [], []);
  const sim = await HeadlessSimulation.create({
    seed,
    layout: {
      ...city,
      ...chunks,
      buildings: [],
      landmarks: [],
      cones: [],
      walls,
      curbs: [],
      potholes: [],
      surfacePads: [],
    },
  });
  const input = makeInput();
  const rows = [];
  try {
    for (const car of VEHICLE_PRESET_ORDER)
      for (const angle of [0, 0.379, 0.894, Math.PI / 2])
        for (const side of [-1, 1])
          for (const gap of [0.05, 0.1, -0.12])
            for (const speed of [8, 28]) {
              sim.reset(seed, car);
              const yaw = wall.yawRad + angle,
                dx = -Math.sin(yaw),
                dz = -Math.cos(yaw);
              const extent =
                wall.fixture === 'tree'
                  ? wall.halfWidthX
                  : Math.abs(Math.cos(angle)) * wall.halfWidthX +
                    Math.abs(Math.sin(angle)) * wall.halfLengthZ;
              const offset = (extent + sim.getPreset().halfWidthM + gap) * side;
              sim.teleportToPose(-dx * 5 - dz * offset, -dz * 5 + dx * offset, yaw);
              const rig = sim['rig'];
              rig['chassisBody'].setLinvel({ x: speed * dx, y: 0, z: speed * dz }, true);
              const v = sim.getSnapshot();
              const object = rig['chunkManager']['bodies'].walls[0]!.collider(0);
              let hit = 0,
                minimum = Infinity;
              for (let i = 0; i < Math.ceil((120 * 11) / speed); i++) {
                const contact = rig['chassisCollider'].contactCollider(object, 0.42);
                if (contact) minimum = Math.min(minimum, contact.distance);
                sim.step(input);
                if (v.totalCollisions) {
                  hit = i + 1;
                  break;
                }
              }
              const progress = v.position.x * dx + v.position.z * dz;
              const row = {
                id: original.id,
                car,
                angle,
                side,
                speed,
                gap,
                offset,
                minimum,
                hit,
                progress,
              };
              assert(
                gap > 0 ? !hit && progress > 4 && Math.abs(minimum - gap) < 0.01 : hit,
                JSON.stringify(row),
              );
              rows.push(row);
            }
    return rows;
  } finally {
    sim.dispose();
  }
}

const all = await placements();
const trees = street.obstacles
  .filter((w) => w.fixture === 'tree')
  .sort((a, b) => a.halfWidthX - b.halfWidthX);
const cases = [trees[0]!, trees.at(-1)!, street.obstacles.find((w) => w.fixture === 'bench')!];
const runs = [];
for (const wall of cases) runs.push(...(await clearance(wall)));
for (const kind of kinds) {
  const rows = all.filter((r) => r.kind === kind);
  console.log(
    kind,
    rows.length,
    rows.filter((r) => r.tiles.length > 1).length,
    Math.max(...rows.map((r) => r.error)),
  );
}
console.log(
  street.flags.length,
  'banners',
  runs.filter((r) => r.hit).length,
  'controls',
  runs.filter((r) => !r.hit).length,
  'passes',
);
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/fixtures';
mkdirSync(dir, { recursive: true });
writeFileSync(
  join(dir, 'fixtures.json.gz'),
  gzipSync(JSON.stringify({ seed, flags: street.flags.length, all, runs })),
);
