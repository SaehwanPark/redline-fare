import { Buffer } from 'node:buffer';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const ff = (args, options = {}) =>
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args], {
    maxBuffer: 16000000,
    ...options,
  });
export function frame(file, filter) {
  return ff(['-i', file, '-vf', filter, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
}
export function contactSheet(out, name, paths, cols, w, h, filter) {
  const rows = paths.length / cols;
  assert(Number.isInteger(rows));
  const rgb = Buffer.alloc(3 * w * h * paths.length);
  for (const [i, file] of paths.entries()) {
    const data = frame(file, filter);
    assert.equal(data.length, w * h * 3);
    for (let y = 0; y < h; y++)
      data.copy(
        rgb,
        3 * w * ((Math.floor(i / cols) * h + y) * cols + (i % cols)),
        3 * w * y,
        3 * w * (y + 1),
      );
  }
  const temp = mkdtempSync(join(tmpdir(), 'redline-sheet-'));
  try {
    const file = join(temp, 'sheet.rgb');
    writeFileSync(file, rgb);
    ff([
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      '-s',
      w * cols + 'x' + h * rows,
      '-i',
      file,
      '-frames:v',
      '1',
      '-q:v',
      '2',
      join(out, name),
    ]);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
