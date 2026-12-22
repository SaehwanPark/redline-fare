// Reconstruct the only possible stationary canvases from a real full-resolution
// frame and the differences between *independent production* screenshots.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { sha } from './art-camera-views.mjs';
import { verifyOutside } from './art-pixel-changes.mjs';

const exact = { peak: 0, sum: 0, changed: 0, worst: null };

export function stationaryFrames(pixels, pairs, exposures) {
  assert.equal(pixels.length, 1280 * 720 * 4);
  const valid = new Map([[sha(pixels), exact]]);
  if (pairs.length === 0) {
    assert.equal(exposures.size, 1);
    return valid;
  }
  assert.equal(pairs.length, 1);
  const [{ a, b, changes }] = pairs;
  assert.deepEqual(new Set([a, b]), exposures);
  assert.equal(changes.length, 1);
  verifyOutside(changes);
  const [index, r, g, blue, s, t, u] = changes[0];
  assert.notEqual(index, 631 * 1280 + 1275);
  const offset = index * 4;
  const peak = Math.abs(54 * (r - s) + 183 * (g - t) + 19 * (blue - u)) / 256;
  assert(peak > 0);
  const copy = Buffer.from(pixels);
  for (const [before, after] of [
    [
      [r, g, blue, 255],
      [s, t, u, 255],
    ],
    [
      [s, t, u, 255],
      [r, g, blue, 255],
    ],
  ]) {
    copy.set(before, offset);
    const worst = { x: index % 1280, y: Math.floor(index / 1280), before, after };
    valid.set(sha(copy), { peak, sum: peak, changed: 0, worst });
  }
  // The saved canvas itself must be one of the two production colours.
  assert.equal(valid.size, 2);
  return valid;
}

export function stationaryRows({ width, height, backend, rows, hashes }, valid) {
  assert.deepEqual([backend, width, height, rows.length], ['WebGPU', 1280, 720, 120]);
  if (hashes) {
    assert.equal(hashes.length, rows.length + 1);
    for (const digest of hashes) assert(valid.has(digest), 'Unknown stationary frame');
  }
  const different = rows.filter((row) => row.worst);
  // The original luminance-only capture must also stay in one direction
  // relative to its fixed reference. Separate RGBA runs require every byte.
  const delta = hashes
    ? valid.get(hashes[0])
    : [...valid.values()].find((v) =>
        v.worst?.before.every((c, i) => c === different[0]?.worst.before[i]),
      );
  for (const [index, row] of rows.entries()) {
    const same = hashes ? hashes[0] === hashes[index + 1] : !row.worst;
    if (!same) assert(delta?.worst);
    assert.deepEqual(row, { index, ...(same ? exact : delta) });
  }
  return different.length;
}
