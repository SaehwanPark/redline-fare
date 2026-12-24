import { it, expect } from 'vitest';
import { CircuitDriver } from '../src/core/competition/driver';
import { guideProfile } from '../src/data/guide-profile';
import { STOCK_ASSISTS } from '../src/shared/driver-settings';
import { VEHICLE_PRESETS } from '../src/shared/presets';
import { levels, styles } from '../src/shared/circuit/difficulty';
import { CornerGuide } from '../src/shared/circuit/guide';
import { reverseRoute, TrackPosition } from '../src/shared/circuit/track';
import { slope } from '../dev/mountain/slope';

it('keeps driver choices and directional advice separate from measured stock limits', () => {
  const road = slope(),
    back = reverseRoute(road);
  const car = VEHICLE_PRESETS.ff_compact,
    copy = structuredClone(car);
  const profile = guideProfile(car, 'Sport', STOCK_ASSISTS);
  const down = new CornerGuide(road, true, profile, 'safe'),
    up = new CornerGuide(back, true, profile, 'safe');
  expect(down.limits.some((v, i) => v !== up.limits[up.limits.length - 1 - i])).toBe(true);
  const loc = new TrackPosition(road, road.gates.at(-1)!);
  loc.update(road.points[road.gates.at(-1)!]!);
  for (const level of levels) {
    const driver = new CircuitDriver(road, 71, 1, styles[level], car);
    const input = { ...driver.input };
    down.update(loc, 60);
    expect(down.direction).toBe(0);
    expect(down.brake).toBe(false);
    expect(driver.input).toEqual(input);
    expect(car).toEqual(copy);
    expect(guideProfile(car, 'Sport', STOCK_ASSISTS)).toEqual(profile);
  }
});
