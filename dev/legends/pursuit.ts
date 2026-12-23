import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import type {} from './film';

const path = process.argv[2] ?? 'artifacts/legends';
const root = path + '/views/evo/';
const output = process.argv[3] ?? path + '/evidence/evo';
type Shot = Awaited<ReturnType<Window['legendProbe']['shot']>>;
function rgb(file: string) {
  const buffer = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', file + '.png', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'],
    { maxBuffer: 3000000 },
  );
  assert(buffer.length === 1280 * 720 * 3);
  return buffer;
}
const records = [];
let first: number[] | undefined;
for (const backend of ['webgpu', 'webgl2'])
  for (const hour of ['day', 'night']) {
    const prefix = backend + '-' + hour;
    const shots: Shot[] = JSON.parse(readFileSync(root + prefix + '.ghost.json', 'utf8'));
    assert(shots.length === 8);
    const ticks = shots.map((s) => s.tick);
    if (!first) first = ticks;
    assert.deepEqual(ticks, first);
    for (const [i, r] of shots.entries()) {
      const mark = [19107, 19800, 20350, 20405][i >> 1]!;
      assert(r.model === 'evo' && r.backendName.toLowerCase().endsWith(backend));
      assert(r.s >= mark && r.s - mark < 1 && r.hood === Boolean(i % 2));
      const g = r.ghost;
      assert(
        g &&
          !g.outside &&
          !g.hud &&
          !g.blocked &&
          g.opacity > 0.4 &&
          g.distance > 15 &&
          g.distance < 50,
      );
      assert(r.drawCalls <= 100 && r.minClearance > 0 && r.patch === 4 && r.maxGap < 0.001);
      assert(
        r.wing &&
          r.wing[0] === r.wing[1] &&
          r.vents?.blades.length === 1 &&
          r.vents.blades[0] === r.vents.angle,
      );
      if (mark < 20000) assert(r.speed > 350);
      else assert(r.inside.length && r.speed > 200);
      assert(r.inside.every((b) => !b.blocked && !b.hud));
      const base = prefix + '-pursuit-' + mark + '-' + (r.hood ? 'hood' : 'chase');
      const on = rgb(root + base),
        off = rgb(root + base + '-off');
      let changed = 0,
        total = 0,
        peak = 0;
      for (let y = Math.round(g.y) - 13; y <= Math.round(g.y) + 13; y++)
        for (let x = Math.round(g.x) - 19; x <= Math.round(g.x) + 19; x++) {
          const at = (y * 1280 + x) * 3;
          let diff = 0;
          for (let j = 0; j < 3; j++) diff = Math.max(diff, Math.abs(on[at + j]! - off[at + j]!));
          if (diff >= 8) changed++;
          peak = Math.max(peak, diff);
          total += diff;
        }
      assert(changed > 20 && peak >= 24, JSON.stringify({ base, changed, total, peak }));
      if (mark === 19107 || mark === 20350)
        execFileSync('cwebp', [
          '-quiet',
          '-q',
          '88',
          root + base + '.png',
          '-o',
          output + '/frames/' + base + '.webp',
        ]);
      records.push({ base, ...r, changed, total, peak });
    }
  }
writeFileSync(output + '/pursuit.json', JSON.stringify(records, null, 2) + '\n');
console.log({
  n: records.length,
  boards: records.reduce((n, r) => n + r.inside.length, 0),
  least: Math.min(...records.map((r) => r.changed)),
  max: Math.max(...records.map((r) => r.drawCalls)),
});
