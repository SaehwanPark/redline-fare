import { expect, it } from 'vitest';
import { timeToContact } from '../src/traffic/conflict';

it('intersects relative longitudinal and lateral occupancy intervals including stationary axes', () => {
  expect(timeToContact(35, 0, -30, 0, 4.45, 1.85)).toBeCloseTo(30.55 / 30);
  expect(timeToContact(35, 0, 10, 0, 4.45, 1.85)).toBe(Infinity);
  expect(timeToContact(0, 0, 0, 0, 4, 2)).toBe(0);
  expect(timeToContact(20, 3.6, -20, 0, 4, 2)).toBe(Infinity);
  for (const dir of [-1, 1]) {
    expect(timeToContact(0, dir * 12, 0, -dir * 5, 4, 2)).toBe(2);
    expect(timeToContact(24, dir * 12, -10, -dir * 5, 4, 2)).toBe(2);
    expect(timeToContact(24, dir * 12, -20, -dir * 5, 4, 2)).toBe(Infinity);
  }
});
