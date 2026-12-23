import { testCar } from './test-car';
import { check, readTrack } from './run';
import { devices } from '../circuit/devices';
const id = process.argv[2] ?? 'north';
const trial = { spec: testCar(), track: readTrack(id), seed: 731, laps: 1 };
for (const device of devices)
  await check(
    { ...trial, device, pace: device === 'analog' ? 1 : 0.88 },
    'artifacts/legacy136/' + id + '-' + device,
    device === 'analog',
  );
if (id === 'north')
  await check({ ...trial, device: 'analog', pace: 1, fault: true }, 'artifacts/legacy136/outside');
