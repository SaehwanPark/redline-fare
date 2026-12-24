import { expect, it } from 'vitest';
import { MountainTrip } from '../src/shared/mountain-trip';
import { formatTime } from '../src/shared/circuit/timing';
import { FIXED_DT } from '../src/shared/types';

it('waits for a grounded stop and a single unpaused confirmation between legs', () => {
  const trip = new MountainTrip();
  expect(trip.confirm(false)).toBe(false);
  expect(trip.finish(true, 99, true)).toBe(false);
  expect(trip.finish(false, 513.43248, true)).toBe(true);
  expect(trip.finish(false, 22, true)).toBe(false);
  trip.stop(1, 4);
  trip.stop(0, 2);
  expect(trip.confirm(false)).toBe(false);
  trip.stop(0.09, 4);
  expect(trip.confirm(true)).toBe(false);
  expect(trip.confirm(false)).toBe(true);
  expect(trip.confirm(false)).toBe(false);
  expect(trip.finish(false, 10, true)).toBe(false);
  expect(trip.finish(true, 514.81148, true)).toBe(true);
  expect(trip.finish(true, 11, false)).toBe(false);
  expect(trip.invalid).toBe(false);
  expect(trip.total).toBeCloseTo(123389.2752, 6);
  expect(formatTime(trip.total * FIXED_DT)).toBe('17:08.244');
});

it.each(['down', 'braking', 'turn', 'up', 'complete'])(
  'discards stale input after abandoning %s',
  (phase) => {
    const trip = new MountainTrip();
    if (phase !== 'down') trip.finish(false, 435, true);
    if (!['down', 'braking'].includes(phase)) trip.stop(0, 4);
    if (['up', 'complete'].includes(phase)) trip.confirm(false);
    if (phase === 'complete') trip.finish(true, 453, true);
    expect(trip.stage).toBe(phase);
    trip.close();
    trip.stop(0, 4);
    expect(trip.confirm(false)).toBe(false);
    expect(trip.finish(true, 1, true)).toBe(false);
    expect(trip.finish(false, 1, true)).toBe(false);
    expect(new MountainTrip()).toMatchObject({ stage: 'down', down: 0, up: 0, invalid: false });
  },
);
