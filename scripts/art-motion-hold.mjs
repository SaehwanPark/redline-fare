// Independent frozen exposures. Reconstruct every changed pixel from
// the first PNG before storing the compact repeat records.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { file, sha } from './art-camera-views.mjs';

const width = 1280;
const size = width * 720;
const word = (n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
function digest(row) {
  assert.equal(row.hash.length, 32);
  assert(row.hash.every((v) => word(v) && v < 256));
  return Buffer.from(row.hash).toString('hex');
}
export function rgba(path, hash) {
  assert.equal(file(path), hash);
  const image = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-threads', '1', '-i', path, '-pix_fmt', 'rgba', '-f', 'rawvideo', '-'],
    { maxBuffer: size * 4 + 1 },
  );
  assert.equal(image.length, size * 4);
  return image;
}

export function checkHold(shot, view, frames, path, rejected = false) {
  assert.match(shot.png, /^[0-9a-f]{64}$/);
  const pixels = path && rgba(path, shot.png);
  assert.equal(shot.tick, view.tick);
  assert.equal(shot.camera.length, 16);
  assert(shot.camera.every(Number.isFinite));
  assert.deepEqual(shot.camera.slice(12), [...view.camera, 1]);
  assert.equal(shot.data.length, frames);
  assert.deepEqual(shot.data[0].changes, []);
  const first = digest(shot.data[0]);
  if (pixels) assert.equal(sha(pixels), first);
  let max = 0,
    peak = 0,
    count = 0;
  for (const row of shot.data) {
    const same = digest(row) === first;
    assert.equal(row.changes.length === 0, same);
    if (same) continue;
    const copy = pixels && Buffer.from(pixels);
    let last = -1;
    for (const [index, a, b] of row.changes) {
      assert(word(index) && index > last && index < size);
      last = index;
      assert(word(a) && word(b) && a !== b);
      assert.equal(a >>> 24, 255);
      assert.equal(b >>> 24, 255);
      const [r, g, blue] = [0, 8, 16].map((shift) => ((a >>> shift) & 255) - ((b >>> shift) & 255));
      const delta = Math.abs(54 * r + 183 * g + 19 * blue) / 256;
      peak = Math.max(peak, delta);
      max = Math.max(max, Math.abs(r), Math.abs(g), Math.abs(blue));
      if (copy) {
        assert.equal(copy.readUInt32LE(4 * index), a);
        copy.writeUInt32LE(b, 4 * index);
      }
    }
    if (copy) assert.equal(digest(row), sha(copy));
    assert(row.changes.length <= 128);
    count += row.changes.length;
  }
  // Reuse the existing visibility floor from dev/art/verge-hold.ts.
  // Actual streaming switches retain their stricter separate checks.
  if (!rejected) assert(peak < 8, 'Visible change on stationary exposure');
  return { count, peak, max };
}

export function stills({ id, cuts, rows }, dir, spill = false, rejected = false) {
  const frames = spill ? 120 : 24;
  const chosen = cuts.filter(
    (c) => c.layer === 'redraw' && (!spill || [21, 129, 350, 406].includes(c.frame)),
  );
  if (spill)
    assert.deepEqual(
      chosen.map((c) => c.frame),
      [21, 129, 350, 406],
    );
  else assert.equal(chosen.length, id === 'merge' ? 6 : 12);
  const checked = [];
  for (const c of chosen) {
    assert.deepEqual(c.full.camera, c.bare.camera);
    assert.notEqual(c.full.png, c.bare.png);
    for (const name of ['full', 'bare']) {
      const path = dir && join(dir, (name === 'full' ? 'all-' : 'bare-') + c.frame + '.png');
      const result = checkHold(c[name], rows[c.frame], frames, path, rejected);
      checked.push({ frame: c.frame, name, ...result });
    }
  }
  return checked;
}
