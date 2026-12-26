import { it, expect } from 'vitest';
import { referenceFor } from '../src/data/circuit-references';
import { boundRecord, storedLap, parseLap } from '../src/circuit-store';
import { carId, sports } from '../src/shared/fleet';
import {
  courses,
  recordKey,
  parseSetup,
  circuitPreset,
  selectedCar,
} from '../src/shared/circuit/setup';
import { nextGhost, ghostChoice, targetCar } from '../src/shared/circuit/challenge';
import { DEFAULT_SETTINGS } from '../src/shared/driver-settings';
import { mountainPreset } from '../src/shared/mountain-cars';

it('isolates sports cars by course, model, track, physics and fixed setup revisions', () => {
  const keys = new Set<string>();
  const lap = { time: 5, splits: [1, 2, 2], trace: [0, 2, 3, 5] };
  for (const { id } of courses)
    for (const sport of sports) {
      const setup = parseSetup({
        sport,
        id,
        group: 'sports',
        filter: 'sports',
        mode: 'Drift',
        sportGhost: 'ai',
      });
      expect(circuitPreset(setup)).toBe(mountainPreset(sport));
      expect(selectedCar(setup)).toBe(sport);
      expect(carId(circuitPreset(setup))).toBe(sport);
      const k = recordKey(setup, 6, DEFAULT_SETTINGS);
      expect(k).toContain([id, 6, 5, 'sports', sport, 1, 'Sport'].join(':'));
      expect(boundRecord(k)).toBe(true);
      keys.add(k);
      const record = storedLap(k, lap);
      expect(parseLap(k, 30, record)).toEqual(lap);
      for (const other of [
        recordKey(setup, 7, DEFAULT_SETTINGS),
        k.replace(':1:Sport', ':2:Sport'),
        k.replace(':5:sports', ':4:sports'),
        k.replace(sport, sport === 'nsx' ? 'gc8' : 'nsx'),
      ])
        expect(parseLap(other, 30, record)).toBeNull();
      expect(ghostChoice(setup)).toBe('personal');
      expect(ghostChoice(nextGhost(setup))).toBe('off');
      expect(nextGhost(nextGhost(setup))).toEqual(setup);
      expect(referenceFor(setup, 6)).toBeUndefined();
      expect(targetCar(setup)).toBeNull();
      expect(parseSetup({ ...setup, practice: 0 }).attack).toBe(false);
    }
  expect(keys.size).toBe(15);
});
it('falls back safely when a saved sport is missing or invalid', () => {
  for (const sport of [undefined, '__proto__', 'gt3', 'ff_compact']) {
    const s = parseSetup({ sport, group: 'sports', filter: 'sports' });
    expect(s.group).toBe('road');
    expect(s.filter).toBe('all');
  }
});
