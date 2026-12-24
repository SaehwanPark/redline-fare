import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core';
import { CircuitDriver } from '../../src/core/competition/driver';
import {
  circuitLayout,
  parseTrack,
  reverseRoute,
  TrackPosition,
} from '../../src/shared/circuit/track';
import { circuitTiles } from '../../src/shared/circuit/ribbon';
import { LapClock } from '../../src/shared/circuit/timing';
import { recoveryPoint } from '../../src/shared/mountain';

const down = parseTrack(JSON.parse(readFileSync('public/circuits/haruna.json', 'utf8')), 'haruna');
for (const track of [down, reverseRoute(down)]) {
  const { points } = track;
  const tiles = circuitTiles(track);
  const counts = new Uint8Array(points.length);
  for (const { floor, wall } of tiles) {
    assert.equal(wall.segments.length, 2 * floor.segments.length);
    for (const [k, i] of floor.segments.entries()) {
      counts[i]!++;
      for (const side of [0, 1]) {
        assert.equal(wall.segments[2 * k + side], i);
        for (const end of [0, 1]) {
          const outer = 3 * (k * 18 + 16 * side + end);
          const base = 3 * ((k * 2 + side) * 4 + 2 * (1 - side) + end);
          assert.deepEqual(floor.xyz.slice(outer, outer + 3), wall.xyz.slice(base, base + 3));
        }
      }
    }
  }
  assert(counts.every((n, i) => n === Number(i < points.length - 1)));
  const closest = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    let gap = Infinity,
      other = -1;
    for (let j = i + 35; j < points.length; j++) {
      const b = points[j]!;
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < gap) {
        gap = d;
        other = j;
      }
    }
    if (gap < 40) closest.push({ i, other, gap });
  }
  closest.sort((a, b) => a.gap - b.gap);
  const first = closest[0]!,
    second = closest.find((c) => Math.abs(c.i - first.i) > 90)!;
  for (const { i, other, gap } of [first, second]) {
    assert(gap > 8);
    for (const index of [i, other]) {
      const a = points[index]!,
        b = points[index === i ? other : i]!;
      const loc = new TrackPosition(track, index).update(b);
      assert(Math.abs(loc.index - index) <= 4);
      const safe = recoveryPoint(track, index);
      assert(index >= safe && index - safe < 8);
      const sim = await HeadlessSimulation.create({
        layout: circuitLayout(track, safe),
        seed: 41001,
      });
      try {
        sim.recoverCircuit(safe);
        const state = sim.getSnapshot();
        const idle = new CircuitDriver(track, 41001).input;
        for (let k = 0; k < 30; k++) sim.step(idle);
        assert(
          state.groundedWheels === 4 &&
            Math.abs(loc.update(state.position, safe).s - points[safe]!.s) < 1,
        );
        assert(Math.abs(a.s - loc.s) < 26);
      } finally {
        sim.dispose();
      }
    }
  }
  console.log(track.direction, counts.length, first, second);
}
const start = 2414;
const sim = await HeadlessSimulation.create({
  layout: circuitLayout(down, start),
  seed: 41001,
  drivingMode: 'Sport',
});
try {
  const field = sim.createCircuitField([{ preset: sim.getPreset(), mode: 'Sport' }]);
  const state = sim.getSnapshot();
  for (const wall of [false, true]) {
    field.stage(0, start, 0, 12);
    const clock = new LapClock(down, start);
    const driver = new CircuitDriver(down, 41001);
    const cars = [{ state, loc: clock.loc, spec: sim.getPreset() }];
    let hit = 0;
    for (let i = 0; i < 1400 && clock.loc.index < 2450; i++) {
      const u = driver.drive(cars, 0);
      if (wall && i < 240) {
        u.steer = 1;
        u.throttle = 1;
        u.brake = 0;
      }
      sim.step(u);
      clock.tick(state);
      if (state.penalty === 'wall' && !hit) hit = state.tick;
      assert(Math.abs(clock.loc.lateral) < 4);
    }
    console.log({ wall, hit, index: clock.loc.index, fault: clock.fault });
    if (wall) assert(hit > 0);
    else assert(!clock.fault && !hit && clock.loc.index >= 2450);
    if (!wall) {
      clock.advance(state.tick + 1, clock.loc.s + 38, true, 1);
      assert.equal(clock.fault, 'shortcut');
      const safe = recoveryPoint(down, clock.loc.index);
      sim.recoverCircuit(safe);
      clock.recover(safe);
      assert.equal(clock.fault, 'recovery');
    }
  }
} finally {
  sim.dispose();
}
