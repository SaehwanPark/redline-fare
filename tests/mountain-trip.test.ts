import { expect, it, vi, afterEach } from 'vitest';
import { TimedTrip } from '../src/mountain-trip';
import { mountainRun } from '../src/mountain-run';
import { mountainKey } from '../src/shared/mountain';
import { DEFAULT_SETTINGS } from '../src/shared/driver-settings';
import { slope } from '../dev/mountain/slope';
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

const track = slope();
const setup = { car: 'ff_compact', uphill: false, drill: null, time: 'midday' } as const;
const key = mountainKey(track, setup.car, DEFAULT_SETTINGS);
afterEach(() => vi.unstubAllGlobals());

function storage() {
  const saves = new Map([[key, 'single best']]);
  const ghosts = new Map([[key, 'single ghost']]);
  const setItem = vi.fn((k: string, v: string) => {
    saves.set(k, v);
  });
  const open = vi.fn();
  vi.stubGlobal('localStorage', { getItem: (k: string) => saves.get(k), setItem });
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => ghosts.get(k), setItem: vi.fn() });
  vi.stubGlobal('indexedDB', { open });
  return { saves, ghosts, setItem, open };
}
const create = () => new TimedTrip(track, setup.car, DEFAULT_SETTINGS);
function finish(down = true, up = true, time = 500) {
  const trip = create();
  trip.finish(false, time, down);
  trip.stop(0, 4);
  trip.confirm(false);
  trip.finish(true, time, up);
  return trip;
}
it('skips solo storage during a trip, including after abandonment or a failed write', async () => {
  const { saves, ghosts, setItem, open } = storage();
  const trip = create();
  const run = await mountainRun(track, setup, DEFAULT_SETTINGS, trip);
  expect(run.replay).toBeNull();
  expect(run.clock.save).toBeUndefined();
  trip.finish(false, 500, true);
  trip.close();
  expect(setItem).not.toHaveBeenCalled();
  setItem.mockImplementation(() => {
    throw new DOMException('quota', 'QuotaExceededError');
  });
  expect(finish()).toMatchObject({ stage: 'complete', unsaved: true, best: null });
  expect(open).not.toHaveBeenCalled();
  expect(saves).toEqual(new Map([[key, 'single best']]));
  expect(ghosts).toEqual(new Map([[key, 'single ghost']]));
});
it('retains only a faster valid pair in a separate bound slot', () => {
  const { setItem, saves } = storage();
  const first = finish();
  expect(create().best).toBe(first.total);
  expect(finish(false, true, 432).invalid).toBe(true);
  expect(finish(true, false, 432).invalid).toBe(true);
  expect(finish(true, true, 505).best).toBe(first.total);
  expect(setItem).toHaveBeenCalledTimes(1);
  expect(new TimedTrip(track, 'gc8', DEFAULT_SETTINGS).best).toBeNull();
  expect(new TimedTrip({ ...track, version: 99 }, setup.car, DEFAULT_SETTINGS).best).toBeNull();
  expect(finish(true, true, 499).best).toBeLessThan(first.total);
  expect(setItem).toHaveBeenCalledTimes(2);
  const [k, raw] = setItem.mock.calls[1]!;
  saves.set(k, JSON.stringify({ ...JSON.parse(raw), total: 1 }));
  expect(create().best).toBeNull();
  expect(saves.get(key)).toBe('single best');
});
