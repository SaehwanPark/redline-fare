import { expect, it } from 'vitest';
import { CitySimulation } from '../src/core';
import { PHILLY_GRAPH as roadGraph, PHILLY_WORLD_LAYOUT as layout } from '../src/data/philly-city';
import { makeInput } from '../dev/headless/scenarios';
import { DrivingPenalty } from '../src/physics/driving-penalty';

it('applies the shorter city timers without stacking a wall hit and road recovery', () => {
  const p = new DrivingPenalty('city');
  for (let i = 0; i < 120; i++) p.advance(0, 15);
  p.advance(3, 9);
  expect(p.slowing).toBe(true);
  p.advance(3, 7);
  expect(p.remaining).toBe(180);
  p.contact(11);
  expect(p.advance(4, 7)).toBeCloseTo(0.55);
  expect(p.remaining).toBe(240);
});

it('limits off-road driving and building impacts while leaving streets and curb alignment clear', async () => {
  const city = await CitySimulation.create({ layout, roadGraph, seed: 71, presetId: 'ff_compact' });
  const sim = city.sim;
  const v = sim.getSnapshot();
  const input = Object.freeze(makeInput(1));
  try {
    sim.teleportToPose(4, 286, 0);
    for (let i = 0; i < 600; i++) {
      sim.step(input);
      expect(v.penalty).toBeUndefined();
    }
    expect(v.speedKmh).toBeGreaterThan(60);
    sim.teleportToPose(-370, -730, 0);
    for (let i = 0; i < 119; i++) sim.step(input);
    expect(v.penalty).toBeUndefined();
    sim.step(input);
    expect(v.penalty).toBe('outside');
    for (let i = 0; i < 200; i++) sim.step(input);
    expect(v.speedKmh).toBeLessThan(27);
    for (let i = 0; i < 300 && !v.totalCollisions; i++) sim.step(input);
    expect(v.penalty).toBe('wall');
    expect(v.penaltyTicks).toBeGreaterThanOrEqual(120);
    sim.beginKinematicPose(v.position.x, v.position.y, v.position.z, 0);
    sim.step(input);
    expect(v.penalty).toBeUndefined();
    sim.endKinematicPose();
    expect(input.throttle).toBe(1);
  } finally {
    city.dispose();
  }
});

it('leaves all pickup positions and a rear-end NPC impact free of acceleration penalties', async () => {
  const city = await CitySimulation.create({ layout, roadGraph, seed: 71, presetId: 'ff_compact' });
  const sim = city.sim,
    v = sim.getSnapshot(),
    idle = makeInput();
  try {
    for (const a of roadGraph.anchorById.values()) {
      sim.teleportToPose(a.pos.x, a.pos.z, a.yawRad);
      for (let i = 0; i < 150; i++) sim.step(idle);
      expect(v.penalty, a.id).toBeUndefined();
    }
    sim.reset(71);
    sim.teleportToPose(4, 286, 0);
    const car = {
      id: 0,
      mode: 'kinematic' as const,
      active: true,
      x: 4,
      y: 0.75,
      z: 297,
      yawRad: 0,
      halfWidthM: 0.94,
      halfHeightM: 0.75,
      halfLengthM: 2.15,
    };
    let hit = false;
    sim.setNpcCollisionHandler(() => {
      hit = true;
    });
    for (let i = 0; i < 240; i++) {
      car.z -= 0.08;
      if (!hit) sim.syncNpcProxies([car]);
      sim.step(idle);
      expect(v.penalty).toBeUndefined();
    }
    expect(hit).toBe(true);
  } finally {
    city.dispose();
  }
});
