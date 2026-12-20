import { expect, it } from 'vitest';
import { PHILLY_GRAPH } from '../src/data/philly-city';
import { TitleTraffic } from '../src/title-traffic';

it('animates Broad Street without advancing the first call or sharing mutable traffic', () => {
  const live = new TitleTraffic(PHILLY_GRAPH);
  const still = new TitleTraffic(PHILLY_GRAPH);
  const before = live.update(0);
  const x = before.posX.slice();
  const z = before.posZ.slice();
  expect(before.count).toBeGreaterThan(0);
  for (let i = 0; i < 240; i++) live.update(1 / 60);
  expect(live.seconds).toBeCloseTo(4);
  expect(live.update(0)).toBe(before);
  expect(before.posZ).not.toEqual(z);
  expect(still.seconds).toBe(0);
  expect(still.update(0).posX).toEqual(x);
  expect(still.update(0).posZ).toEqual(z);
});
