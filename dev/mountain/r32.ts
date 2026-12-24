import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { parseTrack, reverseRoute, TrackPosition } from '../../src/shared/circuit/track';
import { bench, gears } from './bench';
import { mountainSimulation } from '../../src/mountain-simulation';
import { mountainPreset } from '../../src/shared/mountain-cars';
import { CircuitField } from '../../src/core/competition/field';

await gears('r32');
const down = parseTrack(JSON.parse(readFileSync('public/circuits/haruna.json', 'utf8')), 'haruna');
const { v, stage, drive, sim } = await bench('r32');
try {
  for (const mixed of [false, true]) {
    stage(21, 350, mixed ? 11.86 : 0);
    let max = 0,
      jump = 0,
      previous = 0,
      speed = 0,
      last = 0,
      slipR = 0,
      slipF = 0,
      grass = false;
    let front = 0,
      rear = 0,
      returnTick = 0;
    for (let i = 0; i < 258; i++) {
      const gas = i >= 90 && i < 150;
      const t = drive(gas ? 0.9 : 0);
      const share = v.frontTorqueShare!;
      assert(share >= 0 && share <= 0.5 && Math.abs(share - previous) <= 0.02000001);
      if (t.total > 0) {
        assert(Math.abs(t.front - t.total * share) < 1e-6);
        if (share > max) {
          max = share;
          front = t.front;
          rear = t.rear;
        }
        for (const w of v.wheels) {
          if (w.index < 2) slipF = Math.max(slipF, w.slipRatio);
          else slipR = Math.max(slipR, w.slipRatio);
          if (w.surface === 'grass') grass = true;
        }
      }
      const a = (v.forwardSpeedMs - speed) * 120;
      if (i >= 92 && i < 150 && share !== previous) jump = Math.max(jump, Math.abs(a - last));
      last = a;
      speed = v.forwardSpeedMs;
      previous = share;
      if (i >= 150 && !returnTick && share === 0) returnTick = i - 149;
    }
    console.log(
      mixed ? 'split' : 'dry',
      'share',
      max.toFixed(4),
      'torques',
      front.toFixed(2),
      rear.toFixed(2),
      'slip',
      slipF.toFixed(4),
      slipR.toFixed(4),
      'step',
      jump.toFixed(3),
      'return',
      returnTick,
    );
    assert.equal(grass, mixed);
    assert(max > 0 && returnTick > 0 && returnTick <= 120 && jump < 2);
  }
} finally {
  sim.dispose();
}

for (const id of ['r32', 'evo6'] as const)
  for (const up of [false, true]) {
    const track = up ? reverseRoute(down) : down;
    const b = await bench(id, track, false);
    try {
      const start = up ? track.points.length - 1 - 155 : 115;
      b.stage(100, start);
      const loc = new TrackPosition(track, start);
      let f = 0,
        r = 0,
        n = 0;
      assert(Math.abs(b.v.speedKmh - 100) < 0.01);
      while (b.v.speedKmh > 1 && b.v.tick < 900) {
        b.drive(0, 0, 1);
        loc.update(b.v.position);
        if (b.v.tick < 30 || b.v.speedKmh < 8 || b.v.groundedWheels !== 4) continue;
        const w = b.v.wheels;
        f += w[0].normalLoadN + w[1].normalLoadN;
        r += w[2].normalLoadN + w[3].normalLoadN;
        n++;
      }
      const metres = loc.s - track.points[start]!.s;
      console.log(id, up ? 'up' : 'down', metres.toFixed(2), Math.round(f / n), Math.round(r / n));
      assert(n > 30 && b.v.speedKmh <= 1 && metres > 0 && f / (f + r) > b.p.mountain!.frontWeight);
    } finally {
      b.sim.dispose();
    }
  }

const start = 767;
const test = await mountainSimulation(down, start, 'r32', 41001);
try {
  const field = new CircuitField(
    test,
    down,
    [
      { preset: test.getPreset(), mode: 'Sport', start, speed: 16 },
      {
        preset: mountainPreset('evo6'),
        mode: 'Sport',
        start: start + 6,
        lateral: -0.55,
        speed: 12,
      },
    ],
    41001,
  );
  const chaser = field.cars[0]!,
    leader = field.cars[1]!;
  let min = Infinity,
    following = false;
  for (let i = 0; i < 900; i++) {
    field.step(chaser.driver.drive(field.cars, 0));
    following ||= chaser.driver.tactic === 'follow';
    assert(
      chaser.driver.tactic !== 'attack' && !chaser.contact.mask && !chaser.state.totalCollisions,
    );
    min = Math.min(
      min,
      leader.loc.s - chaser.loc.s - chaser.spec.halfLengthM - leader.spec.halfLengthM,
    );
  }
  console.log('narrow', 2 * chaser.spec.halfWidthM, min.toFixed(3));
  assert(following && min > 0);
} finally {
  test.dispose();
}
