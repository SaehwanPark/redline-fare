import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { capture } from './lab';

type Sample = Awaited<ReturnType<typeof capture>>;
type Box = NonNullable<Sample['boxes'][number]>;

export function intersect(a: Box, b: Box) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}
export function inspect(dir: string, file: string) {
  const data: Sample = JSON.parse(readFileSync(join(dir, file + '.json'), 'utf8'));
  const rgb = execFileSync(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-i',
      join(dir, file + '-mask.png'),
      '-frames:v',
      '1',
      '-pix_fmt',
      'rgb24',
      '-f',
      'rawvideo',
      '-',
    ],
    { maxBuffer: data.width * data.height * 3 + 1024 },
  );
  assert.equal(rgb.length, data.width * data.height * 3);
  function pixels(box?: Box) {
    const x0 = Math.max(0, Math.floor(box?.left ?? 0)),
      x1 = Math.min(data.width, Math.ceil(box?.right ?? data.width));
    const y0 = Math.max(0, Math.floor(box?.top ?? 0)),
      y1 = Math.min(data.height, Math.ceil(box?.bottom ?? data.height));
    let player = 0,
      ai = 0;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * data.width + x) * 3;
        if (rgb[i]! > 200) player++;
        else if (rgb[i + 1]! > 200) ai++;
      }
    return { player, ai };
  }
  return { data, pixels };
}
if (process.argv[1]?.endsWith('/regions.ts')) {
  for (const phase of process.argv.slice(2)) {
    const dir = join('artifacts/drive', phase);
    const files = readdirSync(dir).filter((s) =>
      phase === '52a' ? /-waiting-\d+.json$/.test(s) : s.endsWith('.json'),
    );
    assert(files.length > 0);
    let peak = 0,
      priorPanel = 0;
    for (const file of files) {
      const { data, pixels } = inspect(dir, file.slice(0, -5));
      const total = pixels();
      if (phase === '52a') assert(total.ai > 1000, file);
      if (phase === '51b' && !data.hood) assert(total.player > 1000, file);
      const boxes = data.boxes.filter((b): b is Box => !!b);
      for (const [index, box] of boxes.entries()) {
        // 51B retained the old right-hand instruments. Measure their
        // overlap with the hood separately from the new verdict panels.
        if (phase === '51b' && data.hood && box.query.includes('speed')) {
          priorPanel = Math.max(priorPanel, pixels(box).player);
          assert.equal(pixels(box).ai, 0);
        } else assert.deepEqual(pixels(box), { player: 0, ai: 0 }, file + ' ' + box.query);
        for (const other of boxes.slice(index + 1))
          assert(!intersect(box, other), file + ' ' + box.query + ' / ' + other.query);
      }
      peak = Math.max(peak, data.calls);
    }
    console.log(
      phase,
      files.length,
      'frames, verdict overlaps 0, peak',
      peak,
      'existing hood/panel px',
      priorPanel,
    );
  }
}
