import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

export function pixels(dir: string) {
  const rgb = (file: string) =>
    execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-i',
        dir + file + '.png',
        '-frames:v',
        '1',
        '-pix_fmt',
        'rgb24',
        '-f',
        'rawvideo',
        '-',
      ],
      { maxBuffer: 4_000_000 },
    );
  const lit = rgb('corner-on'),
    off = rgb('corner-off'),
    before = rgb('previous');
  const beam = rgb('following'),
    dark = rgb('no-spill');
  assert.equal(lit.length, 1280 * 720 * 3);
  // Exclude HUD. Sample the two tail lamps on the Evo, their reflection on
  // the road behind the bumper, and spill from a car behind the GC8.
  let switching = 0,
    lenses = 0,
    bounce = 0,
    spill = 0;
  for (let y = 0; y < 720; y++)
    for (let x = 212; x < 1068; x++) {
      const i = (y * 1280 + x) * 3;
      if (
        Math.max(
          Math.abs(lit[i]! - before[i]!),
          Math.abs(lit[i + 1]! - before[i + 1]!),
          Math.abs(lit[i + 2]! - before[i + 2]!),
        ) > 6
      )
        switching++;
      if (
        x >= 643 &&
        x < 710 &&
        y >= 368 &&
        y < 393 &&
        lit[i]! > 205 &&
        lit[i]! - lit[i + 1]! > 96 &&
        lit[i]! - off[i]! > 50
      )
        lenses++;
      if (
        x >= 651 &&
        x < 722 &&
        y >= 408 &&
        y < 441 &&
        lit[i]! - off[i]! > 14 &&
        lit[i]! - lit[i + 1]! > 16
      )
        bounce++;
      if (x >= 545 && x < 725 && y >= 470 && y < 640 && beam[i + 2]! - dark[i + 2]! > 16) spill++;
    }
  const delta = { switching, lenses, bounce, spill };
  console.log('pixels', delta);
  assert(switching < 30 && lenses >= 20 && bounce > 200 && spill > 600);
  return delta;
}
