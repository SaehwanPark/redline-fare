import assert from 'node:assert/strict';
import { CircuitField } from '../../src/core/competition/field';
import { circuitLayout } from '../../src/shared/circuit/track';
import { readTrack } from '../legends/run';
import { HeadlessSimulation } from '../../src/core';
import { circuitPreset, parseSetup } from '../../src/shared/circuit/setup';

const track = readTrack('gp');
const preset = circuitPreset(parseSetup({}));
const start = 145;
let clean = 0;
// Arena exit at 675 m, then another 200 m along the course.
for (const steer of [0, 0.1, 0.15, 0.2, 0.3, 0.6, 1, -0.2, -0.3, -0.6, -1]) {
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    seed: 71,
    drivingMode: 'Sport',
  });
  try {
    sim.loadPreset(preset, true);
    const field = new CircuitField(
      sim,
      track,
      [
        { preset, mode: 'Sport', start, speed: 36 },
        { preset, mode: 'Sport', start: 400, speed: 36 },
      ],
      71,
    );
    const c = field.cars[0]!;
    let ticks = 0;
    const events = new Set<string>();
    while (c.loc.s < 875 && ticks < 6000) {
      const input = c.driver.drive(field.cars, 0);
      if (steer && ticks < 170) {
        input.steer = steer;
        input.throttle = 1;
        input.brake = 0;
      }
      field.step(input);
      if (c.state.penalty && !events.has(c.state.penalty))
        console.log(c.state.penalty, ticks, c.loc.s, c.state.speedMs);
      if (c.state.penalty) events.add(c.state.penalty);
      ticks++;
    }
    assert(c.loc.s >= 875 && c.loc.s < 876 && Number.isFinite(c.state.speedMs));
    if (!steer) {
      assert.equal(events.size, 0);
      clean = ticks;
    } else {
      assert(events.has('outside') && events.has('rejoin'));
      if (steer >= 0.2) assert(events.has('wall'));
      assert(ticks > clean);
    }
    console.log({
      steer,
      seconds: ticks / 120,
      events: [...events],
      contacts: c.state.totalCollisions,
    });
  } finally {
    sim.dispose();
  }
}
