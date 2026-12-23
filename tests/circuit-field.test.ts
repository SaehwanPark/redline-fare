import { expect, it } from 'vitest';
import { readTrack } from '../dev/legends/run';
import { HeadlessSimulation } from '../src/core';
import { CircuitField, stationBefore } from '../src/core/competition/field';
import { circuitLayout } from '../src/shared/circuit/track';
import { circuitPreset, parseSetup } from '../src/shared/circuit/setup';
import { yawFromQuat } from '../src/shared/math';

it('steps both rigid bodies once, updates relative audio and clears contact on a new grid', async () => {
  const track = readTrack('gp');
  const start = stationBefore(track, 145);
  const preset = circuitPreset(parseSetup({}));
  const sim = await HeadlessSimulation.create({ layout: circuitLayout(track, start), seed: 71 });
  try {
    sim.loadPreset(preset, true);
    const field = new CircuitField(
      sim,
      track,
      [
        { preset, mode: 'Sport', start, speed: 12 },
        { preset, mode: 'Sport', start: start - 2, speed: 21 },
      ],
      71,
    );
    const player = field.cars[0]!,
      rival = field.cars[1]!;
    const before = { ...rival.state.position };
    for (let i = 0; i < 90; i++) field.step(player.driver.input);
    expect(rival.state.tick).toBe(90);
    expect(player.state.tick).toBe(rival.state.tick);
    expect(rival.contact.impacts).toBe(1);
    expect(player.contact.impacts).toBe(1);
    expect(field.sound.posX[0]).toBeCloseTo(rival.state.position.x);
    expect(field.sound.yawRad[0]).toBeCloseTo(yawFromQuat(rival.state.rotation));
    field.reset();
    expect(rival.state.position).toEqual(before);
    expect(rival.state.prevPosition).toEqual(before);
    expect(player.contact.impacts).toBe(0);
    expect(rival.contact.impacts).toBe(0);
    expect(rival.state.tick).toBe(0);
  } finally {
    sim.dispose();
  }
});

it('brakes for the queue in its lane even when another car is closer alongside', async () => {
  const track = readTrack('gp');
  const start = stationBefore(track, 145);
  const preset = circuitPreset(parseSetup({}));
  const sim = await HeadlessSimulation.create({ layout: circuitLayout(track, start), seed: 71 });
  try {
    sim.loadPreset(preset, true);
    const field = new CircuitField(
      sim,
      track,
      [
        { preset, mode: 'Sport', start, lateral: 1.55, speed: 22 },
        { preset, mode: 'Sport', start: start + 1, lateral: -1.55, speed: 22 },
        { preset, mode: 'Sport', start: start + 4, lateral: 1.55, speed: 4 },
      ],
      71,
    );
    const player = field.cars[0]!;
    const input = player.driver.drive(field.cars, 0);
    expect(input.throttle).toBe(0);
    expect(input.brake).toBeGreaterThan(0.9);
  } finally {
    sim.dispose();
  }
});
