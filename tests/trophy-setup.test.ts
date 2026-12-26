import { expect, it } from 'vitest';
import { parseSetup, circuitPreset, selectedCar } from '../src/shared/circuit/setup';
import { fleet, carId } from '../src/shared/fleet';
import { trophyRoutes, trophyMode } from '../src/shared/trophies';
import { trophyCircuit, trophyMountain } from '../src/shared/trophy-setup';
import { mountainPreset } from '../src/shared/mountain-cars';
import { drills, type MountainSetup } from '../src/shared/mountain';

it('opens the intended full solo course for every trophy without modifying prior choices', () => {
  const circuit = parseSetup({
    id: 'north',
    practice: 1,
    attack: false,
    live: true,
    time: 'late_night',
    group: 'sports',
    filter: 'sports',
    sport: 'ae86',
  });
  const pass: MountainSetup = {
    uphill: true,
    time: 'midday',
    drill: drills[0]!,
    duel: { leader: 1, rule: 'classic', opponent: 'evo' },
    car: 'gt2',
  };
  const prior = JSON.stringify({ circuit, pass });
  const keys = new Set<string>();
  for (const route of trophyRoutes)
    for (const car of fleet) {
      const pick = { car, route };
      if (trophyMode(pick) === 'circuit') {
        const s = trophyCircuit(circuit, pick);
        expect(s).toMatchObject({
          id: route,
          time: 'late_night',
          practice: null,
          attack: true,
          live: false,
          filter: 'all',
        });
        expect(selectedCar(s)).toEqual(car);
        keys.add(s.id + ':' + carId(circuitPreset(s)));
      } else {
        const s = trophyMountain(pass, pick);
        expect(s).toMatchObject({
          uphill: route === 'up',
          car,
          time: 'midday',
          drill: null,
          duel: null,
        });
        keys.add((s.uphill ? 'up' : 'down') + ':' + carId(mountainPreset(s.car)));
      }
    }
  expect(keys.size).toBe(90);
  expect(JSON.stringify({ circuit, pass })).toBe(prior);
});
