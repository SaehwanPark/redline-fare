import { expect, it, vi, afterEach } from 'vitest';
import { slope } from '../dev/mountain/slope';
import { reverseRoute } from '../src/shared/circuit/track';
import { DEFAULT_SETTINGS } from '../src/shared/driver-settings';
import { mountainKey } from '../src/shared/mountain';
import { mountainPreset } from '../src/shared/mountain-cars';
import { legends, carId } from '../src/shared/fleet';
import { legendPreset } from '../src/shared/circuit/legends';
import { parseLap, storedLap } from '../src/circuit-store';
import { TimedTrip } from '../src/mountain-trip';
import { MountainSelection } from '../src/mountain-selection';

afterEach(() => vi.unstubAllGlobals());
it.each(legends)('binds %s to its actual Haruna leg and fixed specification', (car) => {
  const track = slope();
  const key = mountainKey(track, car, DEFAULT_SETTINGS);
  const spec = mountainPreset(car);
  expect(key).toContain(':forward:full:' + car + ':legends:1:Sport:4:');
  expect(spec).toEqual(legendPreset(car));
  expect(carId(spec)).toBe(car);
  expect(spec.id).not.toBe(car);
  const lap = { time: 3, splits: [1, 1, 1], trace: [0, 1, 2, 3] };
  const info = storedLap(key, lap);
  expect(parseLap(key, 30, info)).toEqual(lap);
  for (const other of [
    mountainKey(reverseRoute(track), car, DEFAULT_SETTINGS),
    mountainKey(track, spec.id, DEFAULT_SETTINGS),
    key.replace(':4:', ':5:'),
    key.replace('legends:1', 'legends:2'),
  ])
    expect(parseLap(other, 30, info)).toBeNull();
  expect(
    new MountainSelection(() => ({ getItem: () => JSON.stringify({ car }), setItem: vi.fn() })).car,
  ).toBe(car);
});
it.each(['idr', 'one', 'evo'] as const)(
  'discards the old downhill when restarting %s uphill',
  (car) => {
    const track = slope(),
      setItem = vi.fn();
    vi.stubGlobal('localStorage', { getItem: () => null, setItem });
    const trip = new TimedTrip(track, car, DEFAULT_SETTINGS);
    trip.finish(false, 400, true);
    trip.stop(0, 4);
    expect(trip.confirm(false)).toBe(true);
    trip.close();
    expect(trip.finish(true, 2, true)).toBe(false);
    const other = new TimedTrip(track, car, DEFAULT_SETTINGS);
    expect(other.finish(true, 400, true)).toBe(false);
    expect(other.total).toBe(0);
    expect(setItem).not.toHaveBeenCalled();
  },
);
