// Review both the largest screen-wide return and the densest tile.
// The frame index comes from the uncompressed recording, not the crop.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { file, backends } from './art-camera-views.mjs';
import { packed } from './art-water-strikes.mjs';

const folder = 'docs/images/art/1.39.0/probes';

function crop(source, { frame, x, y }) {
  const pixels = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-threads',
    '2',
    '-ss',
    ((frame - 1) / 60).toFixed(8),
    '-i',
    source,
    '-vf',
    `crop=192:128:${x}:${y},tile=3x1`,
    '-frames:v',
    '1',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    'pipe:1',
  ]);
  assert.equal(pixels.length, 192 * 128 * 3 * 3);
  return pixels;
}

function row(motion, frame) {
  const [, , , count, highest, tile] = motion[frame - 1];
  assert(frame > 0 && frame < motion.length && tile >= 0 && highest > 0);
  // Each cell in the brightness mask covers 4x4 native pixels.
  const x = Math.max(0, Math.min(1280 - 192, (tile % 40) * 32 + 16 - 96));
  const y = Math.max(0, Math.min(720 - 128, Math.floor(tile / 40) * 32 + 16 - 64));
  return { frame, x, y, count, highest };
}

export function peaks({ builds, captures }, dest, root) {
  const index = [];
  if (root) mkdirSync(folder, { recursive: true });
  for (const [n, role] of ['base', 'prior', 'final'].entries()) {
    const { version } = builds[n];
    for (const api of backends) {
      const rows = [],
        strips = [];
      for (const capture of captures) {
        if (capture.api !== api) continue;
        const { id } = capture;
        const { most, hot, video } = capture[role];
        const { motion } = packed(join(dest, version, api, id + '-report.json.gz'));
        const pair = [row(motion, most), row(motion, hot)];
        if (root) {
          const source = join(root, 'final', version, api, id, 'drive.mp4');
          assert.equal(file(source), video.sha);
          for (const position of pair) strips.push(crop(source, position));
        }
        rows.push({ id, pair });
      }
      assert.equal(rows.length, 7);
      const name = join(folder, 'peaks-' + version + '-' + api + '.png');
      if (root)
        execFileSync(
          'ffmpeg',
          [
            '-nostdin',
            '-y',
            '-v',
            'error',
            '-f',
            'rawvideo',
            '-pixel_format',
            'rgb24',
            '-video_size',
            '576x128',
            '-i',
            'pipe:0',
            '-vf',
            'tile=2x7:padding=5',
            '-frames:v',
            '1',
            name,
          ],
          { input: Buffer.concat(strips) },
        );
      index.push({ version, api, rows, sha: file(name) });
    }
  }
  return index;
}
