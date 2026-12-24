import { expect, it } from 'vitest';
import { DrivingPenalty } from '../src/physics/driving-penalty';

it('requires three wheels back, restarts on another excursion and clears on reset', () => {
  const p = new DrivingPenalty();
  for (let i = 0; i < 119; i++) p.advance(0, 20);
  expect(p.slowing).toBe(false);
  p.advance(0, 20);
  p.advance(2, 20);
  expect(p.slowing).toBe(true);
  p.advance(3, 20);
  expect(p.remaining).toBe(240);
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
  expect(p.advance(4, 20)).toBeCloseTo(0.55);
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
