import { expect, it } from 'vitest';
import { DRIVING_MODES } from '../src/shared/presets';
import { CircuitGrip } from '../src/physics/circuit-grip';
import { FIXED_DT } from '../src/shared/types';

const sport = DRIVING_MODES.Sport;

it('modulates hard braking progressively and only where grip is exhausted', () => {
  const grip = new CircuitGrip();
  const tick = (pressure = 1) => grip.update(sport, pressure, 0, 30, 0, 0, FIXED_DT);
  const force = () => grip.limit(-5000, 3200, 5000, 0);
  for (let i = 0; i < 7; i++) tick();
  expect(force()).toBe(-5000);
  tick(0);
  tick();
  expect(force()).toBe(-5000);
  let previous = force();
  for (let i = 0; i < 20; i++) {
    tick();
    expect(force()).toBeGreaterThanOrEqual(previous);
    previous = force();
  }
  expect(force()).toBeGreaterThan(-3200);
  expect(grip.limit(-5000, 6400, 5000, 0)).toBe(-5000);
  expect(grip.limit(-5000, 3200, 0, 0)).toBe(-5000);
  grip.reset();
  tick();
  expect(force()).toBe(-5000);
});

it('reserves torque through a turn, respecting driving mode, reverse, slide and handbrake exits', () => {
  const grip = new CircuitGrip();
  const request = () => grip.limit(6000, 3000, 0, 6000);
  const turn = (mode = sport) => {
    grip.update(mode, 0, 0, 30, -0.2, 0.03, FIXED_DT);
    return request();
  };
  grip.update(sport, 0, 0, 30, 0, 0, FIXED_DT);
  const straight = request();
  expect(turn()).toBeLessThan(straight);
  expect(turn(DRIVING_MODES.Comfort)).toBeLessThan(turn());
  expect(turn(DRIVING_MODES.Drift)).toBeGreaterThan(turn());
  expect(grip.limit(1500, 3000, 0, 1500)).toBe(1500);
  grip.update(sport, 0, 0, 30, 0.2, 0.15, FIXED_DT);
  expect(request()).toBe(6000);
  grip.update(sport, 0, 1, 30, 0.2, 0, FIXED_DT);
  expect(request()).toBe(6000);
  grip.update(sport, 0, 0, -12, 0.1, 0, FIXED_DT);
  expect(request()).toBe(6000);
});
