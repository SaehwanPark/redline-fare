import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core';
import { PHILLY_WORLD_LAYOUT as layout } from '../../src/data/philly-city';
import type { WallDef } from '../../src/shared/world-layout';
import { makeInput } from './scenarios';

type Base = Pick<WallDef, 'id' | 'centerX' | 'centerZ' | 'yawRad'>;
const coast = makeInput();

// Aim from the road at the visible base. Stage only the initial pose and
// velocity, then let Rapier handle the curb and the impact.
function approach(sim: HeadlessSimulation, base: Base, speedMs: number) {
  const { id, centerX, centerZ, yawRad } = base;
  const yaw = yawRad - Math.PI / 2;
  const dx = -Math.sin(yaw),
    dz = -Math.cos(yaw);
  sim.reset();
  sim.teleportToPose(centerX - dx * 3.5, centerZ - dz * 3.5, yaw);
  const rig = sim['rig'];
  rig['chassisBody'].setLinvel({ x: speedMs * dx, y: 0, z: speedMs * dz }, true);
  rig.snapshot.linearVelocity.x = speedMs * dx;
  rig.snapshot.linearVelocity.z = speedMs * dz;

  const v = sim.getSnapshot();
  let tick = 0,
    beforeKmh = 0,
    afterKmh = 0,
    minDistance = 3.5,
    minUpright = 1;
  for (let i = 1; i <= 90; i++) {
    const previous = v.speedKmh;
    sim.step(coast);
    const distance = (centerX - v.position.x) * dx + (centerZ - v.position.z) * dz;
    minDistance = Math.min(minDistance, distance);
    minUpright = Math.min(minUpright, v.uprightDot);
    if (!tick && v.totalCollisions) {
      tick = i;
      beforeKmh = previous;
      afterKmh = v.speedKmh;
    }
    if (tick && i - tick >= (speedMs === 8 ? 60 : 24)) break;
  }
  const broken = v.poles?.fallen.some((p) => p.id === id);
  const manager = rig['chunkManager'];
  const body = manager['bodies'].walls[layout.walls.findIndex((w) => w.id === id)]!;
  const enabled = body.isEnabled();
  assert(enabled === !broken && body.numColliders() === 2, id + ' contact body');
  assert.equal(v.poles?.fallen.length, Number(broken), id + ' fracture count');
  return {
    id,
    speedMs,
    yaw,
    centerX,
    centerZ,
    tick,
    beforeKmh,
    afterKmh,
    minDistance,
    minUpright,
    enabled,
    impulseNs: v.poles?.impulse,
    broken,
  };
}

export async function sweepPoles() {
  const street = layout.street;
  assert(street);
  const targets = [
    ...street.signals,
    ...street.lamps.map(({ poleId, center, yaw }) => {
      assert(poleId);
      return { id: poleId, centerX: center[0], centerZ: center[2], yawRad: yaw };
    }),
  ];
  const ids = targets.map((t) => t.id);
  const walls = layout.walls.filter((w) => w.fixture === 'lamp' || w.fixture === 'signal');
  assert.equal(new Set(ids).size, targets.length);
  assert.deepEqual(walls.map((w) => w.id).sort(), ids.sort());

  const sim = await HeadlessSimulation.create({ layout, presetId: 'ff_compact', seed: 20261219 });
  const impacts: string[] = [];
  const results = [];
  sim.eventBus.subscribe((event) => {
    if (event.type === 'collision') impacts.push(event.targetId ?? event.targetKind);
  });
  try {
    for (const speed of [8, 20]) {
      for (const target of targets) {
        impacts.length = 0;
        const row = approach(sim, target, speed);
        const details = JSON.stringify(row);
        assert.deepEqual(impacts, [row.id], details);
        assert(row.broken === (speed === 20) && row.beforeKmh > row.afterKmh, details);
        assert(row.minUpright > 0.98, details);
        assert(row.broken ? row.minDistance < 0 : row.minDistance > 2, details);
        results.push({ ...row, impacts: impacts.slice() });
      }
    }
    writeFileSync('artifacts/all-poles.json', JSON.stringify(results));
    console.log({
      signals: street.signals.length,
      lamps: street.lamps.length,
      contacts: results.length,
    });
  } finally {
    sim.dispose();
  }
}
