import { expect, it } from 'vitest';
import { carId, carName, fleet, isCar, isLegend, isSport } from '../src/shared/fleet';
import { MountainSelection } from '../src/mountain-selection';
import { VEHICLE_PRESET_ORDER, VEHICLE_PRESETS, isVehicleId } from '../src/shared/presets';
import { mountainPreset, mountainOrder } from '../src/shared/mountain-cars';
import { legendPreset } from '../src/shared/circuit/legends';
import { models } from '../src/shared/circuit/grid';

it('keeps public IDs and names unique, even across donor chassis', () => {
  expect(fleet.length).toBe(18);
  expect(new Set(fleet).size).toBe(18);
  expect(new Set(fleet.map(carName)).size).toBe(18);
  for (const id of fleet) {
    const spec = isLegend(id) ? legendPreset(id) : mountainPreset(id);
    expect(carId(spec)).toBe(id);
    expect(spec.name).toBe(carName(id));
    expect(isCar(spec.name)).toBe(false);
    if (!isVehicleId(id)) {
      expect(carName(id)).not.toMatch(
        /Impreza|Lancer|Skyline|Trueno|NSX|Porsche|Mercedes|Volkswagen|Manthey/,
      );
      expect(spec.id).not.toBe(id);
      expect(isSport(id)).toBe(!!spec.mountain);
    } else expect(spec).toBe(VEHICLE_PRESETS[id]);
  }
  for (const bogus of ['constructor', '__proto__', true, null]) expect(isCar(bogus)).toBe(false);
  expect(models.slice(0, 8)).toEqual(VEHICLE_PRESET_ORDER);
  expect(mountainOrder.slice(0, 8)).toEqual(VEHICLE_PRESET_ORDER);
});

it('restores stable IDs only and keeps a failed change local to the menu', () => {
  let data = '{"car":"Skycrest GT-32","opponent":"__proto__"}',
    full = false;
  const storage = () => ({
    getItem: () => data,
    setItem: (_k: string, v: string) => {
      if (full) throw Error('quota');
      data = v;
    },
  });
  const prefs = new MountainSelection(storage);
  expect([prefs.car, prefs.opponent]).toEqual(['ff_compact', null]);
  prefs.save('gc8', 'r32');
  full = true;
  prefs.save('ff_exec', null);
  expect(prefs.temporary).toBe(true);
  expect(prefs.car).toBe('ff_exec');
  expect(JSON.parse(data)).toMatchObject({ car: 'gc8', opponent: 'r32' });
  expect(new MountainSelection(storage)).toMatchObject({ car: 'gc8', opponent: 'r32' });
});
