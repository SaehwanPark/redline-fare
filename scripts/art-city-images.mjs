import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contactSheet } from './art-sheets.mjs';

const [base, dir] = process.argv.slice(2);
const { build } = JSON.parse(readFileSync(join(dir, 'broad-webgpu.trace.json'), 'utf8'));
const dest = join('docs', 'images', 'art', build.version);
mkdirSync(dest, { recursive: true });
for (const backend of ['WebGPU', 'WebGL2']) {
  const key = backend.toLowerCase();
  const poles = ['day', 'night'].flatMap((light) =>
    ['signal_ns_3_4_0_r', 'lamp_637'].flatMap((id) =>
      [0, 12, 23, 35].map((n) => join(dir, 'poles', [backend, id, light, n].join('-') + '.png')),
    ),
  );
  contactSheet(dest, 'poles-' + key + '.jpg', poles, 4, 400, 225, 'scale=400:225:flags=lanczos');
  // Original scale at the same coordinates in the old and new frames.
  const views = [
    ['broad', 323, 50],
    ['merge', 0, 125],
    ['parkway', 645, 186],
    ['old-city', 0, 135],
  ];
  const sources = views.flatMap(([name]) =>
    [base, dir].flatMap((d) => ['-i', join(d, name + '-' + key + '.png')]),
  );
  const filters = views.flatMap(([, x, y], i) =>
    [0, 1].map((j) => {
      const id = 2 * i + j;
      return '[' + id + ':v]crop=624:234:' + x + ':' + y + '[c' + id + ']';
    }),
  );
  const rows = views.map((_, i) => '[c' + i * 2 + '][c' + (i * 2 + 1) + ']hstack[r' + i + ']');
  const input = join(dir, 'details-' + key + '.png');
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    ...sources,
    '-filter_complex',
    [...filters, ...rows, '[r0][r1][r2][r3]vstack=inputs=4'].join(';'),
    '-frames:v',
    '1',
    input,
  ]);
  execFileSync('cwebp', [
    '-quiet',
    '-q',
    '96',
    input,
    '-o',
    join(dest, 'details-' + key + '.webp'),
  ]);
}
