import assert from 'node:assert/strict';
import { join } from 'node:path';
import { frame } from './art-sheets.mjs';
import { pixelChanges, verifyOutside } from './art-pixel-changes.mjs';

const sites = [
  [21, 641, 268],
  [129, 702, 280],
  [350, 593, 276],
  [406, 603, 270],
];

export function sampleSpill(dirs) {
  return sites.map(([f, x, y]) => {
    const images = dirs.flatMap((dir) =>
      ['all', 'bare'].map((name) => frame(join(dir, name + '-' + f + '.png'), 'null')),
    );
    const [old, dim, current, off] = images;
    const triplets = (index) =>
      images.flatMap((raw) => Array.from(raw.subarray(index * 3, index * 3 + 3)));
    const changed = pixelChanges(old, current).map(([index]) => [index, ...triplets(index)]);
    return { f, changed, dark: pixelChanges(dim, off), point: triplets(y * 1280 + x) };
  });
}

function diff(samples, a, b) {
  return Math.max(...[0, 1, 2].map((i) => Math.abs(samples[3 * a + i] - samples[3 * b + i])));
}

export function verifySpill(scenes) {
  assert.equal(scenes.length, sites.length);
  const totals = [];
  for (const [i, { f, changed, dark, point }] of scenes.entries()) {
    const [at, x, y] = sites[i];
    assert.equal(f, at);
    assert.equal(point.length, 12);
    verifyOutside(dark);
    let far = 0,
      near = 0,
      last = -1,
      peak = 0,
      lower = 0;
    for (const [p, ...colours] of changed) {
      assert(Number.isInteger(p) && p > last && p < 1280 * 720);
      last = p;
      assert.equal(colours.length, 12);
      assert(colours.every((v) => Number.isInteger(v) && v >= 0 && v <= 255));
      const shift = diff(colours, 0, 2);
      assert(shift > 0);
      assert(diff(colours, 1, 3) <= 1);
      if (p === y * 1280 + x) assert.deepEqual(colours, point);
      if (p >= 350 * 1280) {
        near++;
        lower = Math.max(lower, shift);
      }
      if (shift >= 8 && diff(colours, 0, 1) > diff(colours, 2, 3)) far++;
      peak = Math.max(peak, shift);
    }
    // The foreground must remain within the static repeat allowance.
    assert(lower <= 1 && near <= 128);
    assert(far > 0);
    if (f === 406) {
      assert(diff(point, 0, 1) > 24);
      assert.equal(diff(point, 2, 3), 0);
    }
    totals.push({ f, changed: changed.length, dark: dark.length, near, lower, peak, far });
  }
  return totals;
}
