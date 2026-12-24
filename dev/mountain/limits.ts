import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { instrument } from '../duel/dynamometer';
import { mountainModels, mountainPreset } from '../../src/shared/mountain-cars';
import { STOCK_ASSISTS } from '../../src/shared/driver-settings';

const target = 'src/data/generated/mountain-limits.json';
const rig = await instrument();
try {
  const rows = Object.fromEntries(
    mountainModels.map((id) => {
      const preset = mountainPreset(id),
        spec = preset.mountain!;
      const result = rig.measure({
        preset,
        mode: 'Sport',
        parts: null,
        assists: STOCK_ASSISTS,
        physics: spec.physics,
      });
      const { launchKmh, bands, trace } = result;
      return [
        id,
        {
          physics: spec.physics,
          version: spec.version,
          trace,
          launch: Math.round(launchKmh * 10),
          lateral: bands.flatMap((b) => [
            Math.round(10 * b.lateralKmh),
            Math.round(100 * b.lateral),
          ]),
          braking: bands.flatMap((b) => [Math.round(10 * b.brakeKmh), Math.round(100 * b.brake)]),
        },
      ];
    }),
  );
  if (process.argv.includes('--write')) writeFileSync(target, JSON.stringify(rows, null, 2) + '\n');
  else assert.deepEqual(rows, JSON.parse(readFileSync(target, 'utf8')));
  console.log(mountainModels.length, 'stock cars, 8 speed bands');
} finally {
  rig.dispose();
}
