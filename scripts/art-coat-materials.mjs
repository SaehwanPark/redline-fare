import assert from 'node:assert/strict';
import { frame } from './art-sheets.mjs';

const y = (row, i) => (54 * row[i] + 183 * row[i + 1] + 19 * row[i + 2]) / 256;
const delta = (row, i) => Math.max(...[0, 1, 2].map((c) => Math.abs(row[1 + c] - row[i + c])));

// These are post-tonemap values on the actual painted body and windows.
// Compare one source at a time: silhouettes and the sky share pixels and
// the three responses cannot be added to recover a final colour.
function layer(rows, w, h) {
  const counts = [0, 0, 0],
    sums = [0, 0, 0];
  let last = -1,
    luminance = 0,
    washed = 0;
  assert(rows.length > 50);
  for (const row of rows) {
    assert.equal(row.length, 13);
    assert(Number.isInteger(row[0]) && row[0] > last && row[0] < w * h);
    last = row[0];
    for (let k = 1; k < row.length; k++)
      assert(Number.isInteger(row[k]) && row[k] >= 0 && row[k] <= 255);
    luminance += y(row, 1);
    if (row[1] >= 250 && row[2] >= 250 && row[3] >= 250) washed++;
    for (let i = 0; i < 3; i++) {
      const j = 4 + i * 3;
      if (delta(row, j) >= 8) counts[i]++;
      sums[i] += Math.abs(y(row, j) - y(row, 1));
    }
  }
  return { pixels: rows.length, washed, luminance: luminance / rows.length, counts, sums };
}

export function response(samples) {
  const { w, h, paint, glass, alternate, restored, first, lamps, wallInfo } = samples;
  assert.deepEqual([w, h], [1280, 720]);
  assert(lamps >= 0 && lamps <= 8 && wallInfo.length <= 9);
  for (const wall of wallInfo) {
    const [x, z, hx, hz, height, nx, nz, ny, id] = wall;
    assert.equal(wall.length, 9);
    assert(wall.every(Number.isFinite));
    assert(hx > 0 && hz > 0 && height > 0 && ny > 0 && id % 391 === 0);
    const xBays = nx * 2 * hx,
      zBays = nz * 2 * hz;
    assert(Math.abs(Math.round(xBays) - xBays) < 1e-6);
    assert(Math.abs(Math.round(zBays) - zBays) < 1e-6);
    const d = Math.hypot(
      Math.max(0, Math.abs(x - samples.x) - hx),
      Math.max(0, Math.abs(z - samples.z) - hz),
    );
    assert(d <= 112);
  }
  assert.equal(alternate.length, 8);
  let peak = 0,
    visible = 0;
  for (const row of [first, ...alternate, restored]) {
    assert(row.peak >= 0 && row.peak <= 255 && row.different >= row.changed && row.changed >= 0);
    assert.equal(row.changed === 0, row.peak < 8);
    assert(row.affected >= row.changed && row.affected <= row.different);
    peak = Math.max(peak, row.peak);
    visible += row.changed;
  }
  return { paint: layer(paint, w, h), glass: layer(glass, w, h), peak, visible };
}

// Compare the two lossless screenshots with the independently measured
// material mask. Preserve *every* difference, including subthreshold
// changes in the foliage outside the vehicle.
export function difference(before, after, samples) {
  const { w, h } = samples;
  const a = frame(before, 'null'),
    b = frame(after, 'null');
  assert.equal(a.length, w * h * 3);
  assert.equal(a.length, b.length);
  const rows = [];
  for (let i = 0; i < a.length; i += 3) {
    if (a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2]) continue;
    rows.push([i / 3, a[i], a[i + 1], a[i + 2], b[i], b[i + 1], b[i + 2]]);
  }
  return rows;
}

export function localChanges(rows, samples) {
  const panel = new Set(samples.paint.map((r) => r[0])),
    glass = new Set(samples.glass.map((r) => r[0]));
  let last = -1,
    visible = 0,
    outside = 0,
    maxOutside = 0,
    painted = 0,
    glazing = 0;
  for (const row of rows) {
    const p = row[0];
    assert(Number.isInteger(p) && p > last && p < samples.w * samples.h);
    last = p;
    assert.equal(row.length, 7);
    assert(row.slice(1).every((v) => Number.isInteger(v) && v >= 0 && v <= 255));
    assert(delta(row, 4) > 0);
    const change = Math.abs(y(row, 1) - y(row, 4));
    if (change >= 8) {
      visible++;
      if (panel.has(p)) painted++;
      if (glass.has(p)) glazing++;
    }
    if (!panel.has(p) && !glass.has(p)) {
      maxOutside = Math.max(maxOutside, change);
      if (change >= 8) outside++;
    }
  }
  return { visible, outside, maxOutside, painted, glazing };
}
