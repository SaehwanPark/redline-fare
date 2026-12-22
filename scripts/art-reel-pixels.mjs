import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const width = 320,
  height = 180,
  size = width * height;

// Fixed luminance grid on the full frame. A bright-dark-bright return in
// three frames is a review candidate, not automatically a defect. Retain
// the densest 8x8 tile so a small sign is not lost in a full-frame mean.
export function scanPixels(data, frames) {
  assert.equal(data.length, size * frames);
  const rows = [];
  const tiles = new Uint8Array(40 * 23);
  for (let f = 1; f < frames; f++) {
    let sum = 0,
      above = 0,
      large = 0,
      flip = 0;
    let highest = 0,
      tile = -1;
    tiles.fill(0);
    const start = f * size;
    for (let i = 0; i < size; i++) {
      const j = start + i;
      const a = data[j - size],
        b = data[j],
        d = Math.abs(b - a);
      sum += d;
      if (d > 32) above++;
      if (d < 64) continue;
      large++;
      if (f + 1 === frames || Math.abs(a - data[j + size]) > 8) continue;
      flip++;
      const k = ((i / width) >> 3) * 40 + ((i % width) >> 3);
      if (++tiles[k] > highest) {
        highest = tiles[k];
        tile = k;
      }
    }
    rows.push([sum, above, large, flip, highest, tile]);
  }
  return rows;
}

export function motionPixels(path, count) {
  const data = execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-threads',
      '2',
      '-i',
      path,
      '-an',
      '-vf',
      'scale=320:180:flags=area,format=gray',
      '-fps_mode',
      'passthrough',
      '-threads',
      '2',
      '-f',
      'rawvideo',
      'pipe:1',
    ],
    { maxBuffer: size * (count + 2) },
  );
  return scanPixels(data, count);
}

export function similarity(
  master,
  video,
  frames,
  reference = 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
  crop = 'null',
) {
  const lines = execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-threads',
      '2',
      '-i',
      master,
      '-threads',
      '2',
      '-i',
      video,
      '-filter_complex_threads',
      '2',
      '-filter_complex',
      `[0:v]${reference}[ref];[1:v]${crop}[test];[ref][test]ssim=stats_file=-:shortest=1`,
      '-an',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8' },
  )
    .trim()
    .split('\n');
  assert.equal(lines.length, frames);
  return lines.map((line, i) => {
    const m = /^n:(\d+) .* All:([\d.]+)/.exec(line);
    assert(m && Number(m[1]) === i + 1);
    return Number(m[2]);
  });
}
