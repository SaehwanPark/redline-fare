import { mountainModels, type MountainCar } from '../../src/shared/mountain-cars';
import type { MountainModel } from '../../src/shared/types';
import { runRound } from './round';

const opponents: Record<MountainModel, MountainCar> = {
  gc8: 'awd_hatch',
  evo6: 'gc8',
  r32: 'evo6',
  ae86: 'r32',
  nsx: 'ae86',
};
const car = mountainModels.find((x) => x === process.argv[2]);
if (!car) throw Error('Pass one model identifier');
for (const uphill of [false, true]) {
  if (process.argv.includes(uphill ? '--down' : '--up')) continue;
  await runRound(
    { car, uphill, drill: null, time: 'midday' },
    { rule: uphill ? 'breakaway' : 'classic', leader: uphill ? 0 : 1, opponent: opponents[car] },
  );
}
