import assert from 'node:assert/strict';
import { legendPreset, legends, type Legend } from '../../src/shared/circuit/legends';
import { check, readTrack } from './run';
import { devices } from '../circuit/devices';

const [name, id = 'north', mode = 'inputs', folder = 'artifacts/legends'] = process.argv.slice(2);
const car = legends.find((k) => k === name);
assert(car && ['gp', 'north', 'south'].includes(id));
const spec = legendPreset(car),
  track = readTrack(id);
const limitPace: Record<Legend, number> = {
  gt2: 1.04,
  gt3: 1.04,
  idr: 1.01,
  one: 1.04,
  evo: 0.997,
};
const prefix = folder + '/' + car + '-' + id;
if (mode === 'validation') {
  assert.equal(id, 'north');
  for (const seed of [14729, 58313, 91009])
    await check(
      { spec, track, device: 'analog', seed, laps: 1, pace: limitPace[car] },
      prefix + '-' + seed,
      true,
    );
} else {
  assert(mode === 'inputs' || mode === 'endurance');
  for (const device of devices)
    await check(
      { spec, track, device, seed: 731, laps: mode === 'endurance' ? 5 : 1, pace: 0.8 },
      prefix + '-' + device,
      mode === 'inputs' && device === 'analog',
    );
}
