import { boxDepth } from './box-depth';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { HeadlessSimulation } from '../../src/core';
import { PHILLY_WORLD_LAYOUT as layout } from '../../src/data/philly-city';
import { VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import type { WallDef } from '../../src/shared/world-layout';
import { makeInput } from '../headless/scenarios';
import { sourceRevision } from '../headless/revision';
import { sample } from './contact-sample';

const stress = process.argv.includes('--stress');
const beforeFix = process.argv.includes('--before');
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/waterfront';
const coast = makeInput(),
  seed = 20261219;
const { cells, walls } = layout.street!.rivers[0]!;
const masonry = layout.walls.filter((w) => w.fixture === 'masonry');

function wet(x: number, z: number) {
  return cells.some((cell) =>
    cell.every((p, i) => {
      const q = cell[(i + 1) % cell.length]!;
      return (q.x - p.x) * (z - p.z) > (q.z - p.z) * (x - p.x);
    }),
  );
}

function end(w: WallDef, side: number) {
  return {
    x: w.centerX + side * Math.sin(w.yawRad) * w.halfLengthZ,
    z: w.centerZ + side * Math.cos(w.yawRad) * w.halfLengthZ,
  };
}

function targets() {
  const places = [];
  for (const w of walls) {
    const { x, z } = end(w, 1);
    const next = walls.find((o) => Math.hypot(end(o, -1).x - x, end(o, -1).z - z) < 1e-4);
    assert(next, w.id + ' open');
    const nx = Math.cos(w.yawRad) + Math.cos(next.yawRad),
      nz = -Math.sin(w.yawRad) - Math.sin(next.yawRad);
    places.push({ name: w.id + '-corner', faces: [w, next], x, z, yaw: Math.atan2(nx, nz) });
    // The midpoint of the east bank here is in a narrow gap between
    // two boathouses. Start angled strikes on the open landing instead.
    const onRow = masonry.some(
      (m) =>
        Math.abs(w.centerX - m.centerX) < m.halfWidthX + 4 &&
        Math.abs(w.centerZ - m.centerZ) < m.halfLengthZ + 4,
    );
    places.push({
      name: w.id,
      faces: [w],
      ...end(w, onRow ? 0.86 : 0),
      yaw: w.yawRad + Math.PI / 2,
    });
  }
  for (const w of masonry) {
    const sign = w.id.startsWith('lm_chinatown_gate') && w.centerZ < -210 ? -1 : 1;
    const yaw = w.yawRad + (sign * Math.PI) / 2;
    places.push({
      name: w.id,
      faces: [w],
      x: w.centerX + Math.sin(yaw) * w.halfWidthX,
      z: w.centerZ + Math.cos(yaw) * w.halfWidthX,
      yaw,
    });
  }
  return places;
}

function strike(
  sim: HeadlessSimulation,
  point: ReturnType<typeof targets>[number],
  speed: number,
  angle: number,
) {
  const yaw = point.yaw + angle,
    dx = -Math.sin(yaw),
    dz = -Math.cos(yaw);
  sim.reset(seed);
  sim.teleportToPose(point.x - dx * 4, point.z - dz * 4, yaw);
  const pose = sim.getPoseRevision();
  const rig = sim['rig'],
    bumper = rig['chassisCollider'],
    v = sim.getSnapshot();
  const solids = point.faces.map((w) =>
    rig['chunkManager']['bodies'].walls[layout.walls.indexOf(w)]!.collider(0),
  );
  rig['world'].intersectionsWithShape(
    bumper.translation(),
    bumper.rotation(),
    bumper.shape,
    (c) => {
      assert.equal(
        c.handle,
        bumper.handle,
        'Overlapping start ' + point.name + ' ' + sim.getPreset().id + ' ' + angle,
      );
      return true;
    },
  );
  assert(!wet(v.position.x, v.position.z), 'Wet start ' + point.name);
  const start = sample(v);
  rig['chassisBody'].setLinvel({ x: dx * speed, y: 0, z: dz * speed }, true);
  const car = sim.getPreset();
  let depth = -Infinity,
    deepest = 0,
    approach = -Infinity;
  let contact = null,
    before = sample(v),
    hit = null,
    minGap = Infinity,
    overWater = false;
  for (let i = 0; i < Math.ceil(600 / speed) + 48; i++) {
    if (!hit) {
      before = sample(v);
      for (const [j, c] of solids.entries()) {
        const r = bumper.contactCollider(c, 0.75);
        if (r && r.distance < minGap) {
          minGap = r.distance;
          const w = point.faces[j]!;
          const { x, y, z } = r.point2,
            ux = x - w.centerX,
            uz = z - w.centerZ;
          const a = Math.abs(ux * Math.cos(w.yawRad) - uz * Math.sin(w.yawRad)) - w.halfWidthX;
          const b = Math.abs(ux * Math.sin(w.yawRad) + uz * Math.cos(w.yawRad)) - w.halfLengthZ;
          contact = { x, y, z, error: Math.abs(Math.max(a, b, y - w.heightM, -y)), id: w.id };
        }
      }
    }
    sim.step(coast);
    for (const face of point.faces) {
      const d = boxDepth(v, car, face);
      if (d > depth) {
        depth = d;
        deepest = v.tick;
      }
    }
    overWater ||= wet(v.position.x, v.position.z);
    if (!hit && v.totalCollisions) {
      hit = sample(v);
      // Even when the bumper rebounds within this tick, it must be able
      // to reach the target along the initial line at the entry speed.
      const projected = {
        rotation: before.rotation,
        position: {
          x: before.p.x + (dx * speed) / 120,
          y: before.p.y,
          z: before.p.z + (dz * speed) / 120,
        },
      };
      for (const face of point.faces) approach = Math.max(approach, boxDepth(projected, car, face));
    }
    if (hit && v.tick - hit.tick === 36) break;
  }
  assert.equal(sim.getPoseRevision(), pose);
  return {
    car: sim.getPreset().id,
    name: point.name,
    speed,
    angle,
    start,
    before,
    hit,
    after: sample(v),
    minGap,
    depth,
    deepest,
    approach,
    contact,
    overWater,
  };
}

const rows = [];
const points = targets();
for (const presetId of VEHICLE_PRESET_ORDER) {
  const sim = await HeadlessSimulation.create({ layout, seed, presetId });
  try {
    for (const p of points)
      for (const speed of stress ? [12, 26, 48, 68] : [6, 34, 55])
        for (const angle of p.faces.length > 1
          ? [0]
          : stress
            ? [-0.54, -0.16, 0, 0.16, 0.54]
            : [-0.45, 0, 0.45])
          rows.push(strike(sim, p, speed, angle));
  } finally {
    sim.dispose();
  }
  console.log(presetId, rows.length);
}
const missed = rows.filter((r) => !r.hit || !r.contact || r.contact.error > 0.002 || r.overWater);
const failed = rows.filter(
  (r) => !Number.isFinite(r.depth) || r.depth > 0.002 || r.approach < -0.002,
);
console.log(
  'geometry',
  missed.length,
  'depth mm',
  Math.max(...rows.map((r) => r.depth)) * 1000,
  'unreachable mm',
  Math.max(0, ...rows.map((r) => -r.approach)) * 1000,
);
console.log(
  rows.length,
  'failed',
  failed.length,
  'over water',
  rows.filter((r) => r.overWater).length,
  'max error',
  Math.max(...rows.map((r) => r.contact?.error ?? 0)),
);
if (failed.length) console.log([...new Set(failed.map((r) => r.name))], JSON.stringify(failed[0]));
mkdirSync(dir, { recursive: true });
writeFileSync(
  join(dir, stress ? 'water-stress.json.gz' : 'water-contacts.json.gz'),
  gzipSync(JSON.stringify({ seed, revision: sourceRevision(), points, rows })),
);
assert.equal(rows.length, stress ? 9728 : 4800);
assert.equal(missed.length, 0);
if (beforeFix) assert(failed.length > 0);
else assert.equal(failed.length, 0);
