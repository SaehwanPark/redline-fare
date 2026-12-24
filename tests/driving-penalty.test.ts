import { expect, it } from 'vitest';
import { DrivingPenalty } from '../src/physics/driving-penalty';

it('requires three wheels back, restarts on another excursion and clears on reset', () => {
  const p = new DrivingPenalty();
  for (let i = 0; i < 119; i++) p.advance(0, 20);
  expect(p.slowing).toBe(false);
  p.advance(0, 20);
  p.advance(2, 10);
  expect(p.slowing).toBe(true);
  p.advance(3, 10);
  expect(p.remaining).toBe(241);
  p.advance(0, 20);
  expect(p.slowing).toBe(true);
  p.reset();
  expect(p.slowing).toBe(false);
  expect(p.remaining).toBe(0);
});

it('charges one impact per contact and overlaps the two clocks', () => {
  const p = new DrivingPenalty();
  for (let i = 0; i < 120; i++) p.advance(0, 20);
  p.contact(10);
  expect(p.advance(4, 10)).toBeCloseTo(0.55);
  p.contact(10);
  expect(p.advance(4, 20)).toBe(1);
  expect(p.remaining).toBe(359);
  for (let i = 0; i < 359; i++) p.advance(4, 20);
  expect(p.remaining).toBe(0);
});

it('distinguishes a glancing blow from riding the wall', () => {
  const p = new DrivingPenalty();
  for (let i = 0; i < 36; i++) {
    expect(p.remaining).toBe(0);
    p.contact(0.1);
    expect(p.advance(4, 20)).toBe(1);
  }
  expect(p.remaining).toBe(180);
});

it('keeps steering, brakes and low-speed reverse, then ramps forward power for half a second', () => {
  const p = new DrivingPenalty();
  const input = {
    throttle: 1,
    brake: 0.75,
    steerAngleRad: 0.3,
    steerNorm: 1,
    handbrake: 0,
    absActive: false,
    tcsActive: false,
    countersteerRad: 0,
    freelookYaw: 0,
    freelookPitch: 0,
  };
  p.contact(5);
  expect(p.advance(4, 15)).toBeCloseTo(0.7);
  for (let tick = 0; tick < 240; tick++) {
    input.throttle = 1;
    p.apply(input, 2, -0.2);
    expect(input.throttle).toBeCloseTo(Math.max(0, (tick - 180) / 60));
    expect(input.brake).toBe(0.75);
    expect(input.steerAngleRad).toBe(0.3);
    p.advance(4, 2);
  }
  expect(p.remaining).toBe(0);
});
