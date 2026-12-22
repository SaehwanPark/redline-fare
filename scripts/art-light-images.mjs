import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { backends, read } from './art-camera-views.mjs';
import { contactSheet } from './art-sheets.mjs';

const [base, camera, candidate] = process.argv.slice(2);
const { build } = read(candidate, 'broad-webgpu.trace.json');
const dest = join('docs', 'images', 'art', build.version);
mkdirSync(dest, { recursive: true });
for (const key of backends) {
  const pairs = (name, paths) =>
    contactSheet(
      dest,
      name + '-' + key + '.jpg',
      paths,
      2,
      480,
      270,
      'scale=480:270:flags=lanczos',
    );
  pairs(
    'hood',
    ['S2', 'S4', 'S6'].flatMap((id) =>
      ['old-hood', 'hood'].map((dir) => join(camera, dir, id + '-' + key + '.png')),
    ),
  );
  pairs(
    'impact',
    [264, 296, 408].flatMap((tick) =>
      ['unlimited', 'default'].map((mode) =>
        join(candidate, 'wall', [key, mode, tick].join('-') + '.png'),
      ),
    ),
  );
  pairs(
    'pace',
    [40, 80, 120].flatMap((speed) =>
      [base, camera].map((dir) => join(dir, 'pace', speed + '-54-' + key + '.png')),
    ),
  );
  pairs(
    'boarding',
    [410, 542, 658, ['1.38.0', '1.39.0'].includes(build.version) ? 846 : 730].map((tick) =>
      join(candidate, 'old-city-' + key + '-boarding-' + tick + '.png'),
    ),
  );
  pairs(
    'lighting',
    ['broad', 'old-city', 'S3', 'S5'].flatMap((id) =>
      [base, join(candidate, 'fixed')].map((dir) => join(dir, id + '-' + key + '.png')),
    ),
  );
}
