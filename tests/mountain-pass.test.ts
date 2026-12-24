import { expect, it } from 'vitest';
import { DepartureLog } from '../src/core/competition/departure';
import { MountainLine } from '../src/core/competition/mountain-line';
import { slope } from '../dev/mountain/slope';
import { HeadlessSimulation } from '../src/core';
import { circuitLayout } from '../src/shared/circuit/track';
import { CircuitField } from '../src/core/competition/field';
import { VEHICLE_PRESETS } from '../src/shared/presets';

it('attributes a departure to a recent outward shove only on the matching side', () => {
  const log = new DepartureLog();
  for (const sign of [-1, 1]) {
    log.note(2.8 * sign, 3, true, -1.8 * sign, 0, sign);
    log.note(3.1 * sign, 3, false, 0, sign, sign);
    log.note(3.2 * sign, 3, false, 0, sign, sign);
    log.note(2.4 * sign, 3, false, 0, 0, 0);
    log.note(3.1 * sign, 3, true, -1.8 * sign, sign, sign);
    log.note(0, 3, false, 0, 0, 0);
  }
  expect(log).toMatchObject({ pushed: 2, voluntary: 2 });
  log.reset();
  log.note(2.5, 3, true, -1.8, 0, 1);
  for (let i = 0; i < 60; i++) log.note(2.5, 3, false, 0, 0, 0);
  log.note(3.2, 3, false, 0, 0, 0);
  expect(log).toMatchObject({ pushed: 0, voluntary: 1 });
});
it('rechecks the next bend and both widths before committing to the overlap', async () => {
  const track = slope(),
    preset = VEHICLE_PRESETS.ff_compact;
  const sim = await HeadlessSimulation.create({ layout: circuitLayout(track, 50) });
  try {
    const field = new CircuitField(
      sim,
      track,
      [
        { preset, mode: 'Sport', start: 50, speed: 18 },
        { preset, mode: 'Sport', start: 55, lateral: -1, speed: 10 },
      ],
      71,
    );
    const line = new MountainLine(),
      a = field.cars[0]!,
      b = field.cars[1]!;
    line.choose(track, a, b, 28, 2);
    expect(line.tactic).toBe('attack');
    const p = track.points[60]!;
    const width = p.right;
    p.right = 2;
    expect(line.choose(track, a, b, 28, 2)).toBe(0);
    expect(line.tactic).toBe('return');
    p.right = width;
    line.choose(track, a, { ...b, spec: { ...preset, halfWidthM: 2 } }, 28, 2);
    expect(line.tactic).toBe('follow');
  } finally {
    sim.dispose();
  }
});
