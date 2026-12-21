import { expect, it } from 'vitest';
import { boxDepth } from '../dev/art/box-depth';
import { makeInput } from '../dev/headless/scenarios';
import { HeadlessSimulation } from '../src/core';
import { PHILLY_WORLD_LAYOUT as city } from '../src/data/philly-city';
import { VEHICLE_PRESET_ORDER } from '../src/shared/presets';

const coast = makeInput();
const seed = 20261219;
const wall = city.walls.find((w) => w.id === 'water_schuylkill_bank_6')!;

it('stops a sedan at the stone face without a frame of embedded bumper or an early impulse', async () => {
  const sim = await HeadlessSimulation.create({ layout: city, seed, presetId: 'ff_exec' });
  try {
    sim.teleportToPose(wall.centerX, wall.centerZ + 4, 0);
    sim['rig']['chassisBody'].setLinvel({ x: 0, y: 0, z: -55 }, true);
    const v = sim.getSnapshot();
    const p = sim.getPreset();
    let first = 0;
    for (let i = 0; i < 42; i++) {
      const gap = -boxDepth(v, p, wall);
      sim.step(coast);
      if (v.totalCollisions && !first) {
        first = v.tick;
        expect(gap).toBeLessThanOrEqual(55 / 120 + 0.002);
      }
      expect(boxDepth(v, p, wall)).toBeLessThan(0.002);
    }
    expect(first).toBeGreaterThan(0);
    expect(v.position.z).toBeGreaterThan(wall.centerZ);
  } finally {
    sim.dispose();
  }
});

it('lets both flanks pass 2 cm along a river wall at low and high speed', async () => {
  const sim = await HeadlessSimulation.create({ layout: city, seed });
  try {
    for (const car of VEHICLE_PRESET_ORDER)
      for (const side of [-1, 1])
        for (const speed of [6, 34, 68]) {
          sim.reset(seed, car);
          const p = sim.getPreset();
          sim.teleportToPose(
            wall.centerX - side * 3,
            wall.centerZ + wall.halfWidthX + p.halfWidthM + 0.02,
            (-side * Math.PI) / 2,
          );
          sim['rig']['chassisBody'].setLinvel({ x: side * speed, y: 0, z: 0 }, true);
          const v = sim.getSnapshot(),
            rev = sim.getPoseRevision();
          let closest = Infinity;
          for (let i = 0; i < Math.ceil(840 / speed); i++) {
            sim.step(coast);
            closest = Math.min(closest, -boxDepth(v, p, wall));
          }
          expect(closest).toBeGreaterThan(0.015);
          expect(closest).toBeLessThan(0.025);
          expect((v.position.x - wall.centerX) * side).toBeGreaterThan(2);
          expect(v.totalCollisions).toBe(0);
          expect(sim.getPoseRevision()).toBe(rev);
        }
  } finally {
    sim.dispose();
  }
});
