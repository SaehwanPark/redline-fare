// The first page screenshot and the start of boarding are both at tick
// 410, in one tab. Keep both PNGs whenever rendering the scene again
// changes a pixel. No simulation input is sent between the two captures.
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { file } from './art-camera-views.mjs';
import { differences, verifyOutside } from './art-pixel-changes.mjs';

const folder = 'docs/images/art/1.39.0/probes';
const image = (hash) => join(folder, 'pickup-' + hash.slice(0, 16) + '.png');

export function initialPages(paths) {
  mkdirSync(folder, { recursive: true });
  return ['webgpu', 'webgl2'].map((api) =>
    paths.flatMap((root) =>
      [1, 2].map((i) => {
        const name = join(root, 'boarding-' + i, 'old-city-' + api);
        const before = name + '.png',
          after = name + '-boarding-410.png';
        const a = file(before),
          b = file(after);
        if (a !== b) {
          copyFileSync(before, image(a));
          copyFileSync(after, image(b));
        }
        return a;
      }),
    ),
  );
}

export function redraws(pages, captures) {
  assert.equal(pages.length, captures.length);
  const changes = new Map();
  let count = 0;
  for (const [i, before] of pages.entries()) {
    assert.match(before, /^[0-9a-f]{64}$/);
    const sample = captures[i].samples[0];
    assert.equal(sample.state.tick, 410);
    const after = sample.png;
    if (before === after) continue;
    count++;
    for (const hash of [before, after]) assert.equal(file(image(hash)), hash);
    const rows = differences(image(before), image(after));
    assert.equal(rows.length, 1);
    verifyOutside(rows);
    const [[p, ...rgb]] = rows;
    const palette = [rgb.slice(0, 3), rgb.slice(3)].sort();
    if (changes.has(p)) assert.deepEqual(changes.get(p), palette);
    changes.set(p, palette);
  }
  console.log('Same-tick pickup redraws', pages.length, 'different', count);
  return changes;
}

export function verifyPaving(a, b, palette) {
  assert(palette, 'No independent same-tick repaint');
  // Demand the exact two observed colours from both releases, the same
  // scene behind the floor and the same view without the street layers.
  assert.deepEqual([a[1], b[1]].sort(), palette);
  assert.deepEqual(a[7], b[7]);
  assert.deepEqual(a[3], b[3]);
  for (const [, full, background, street, , , page, ground] of [a, b]) {
    assert.deepEqual(background, full);
    assert.deepEqual(page, full);
    assert(full.some((channel, i) => Math.abs(channel - ground[i]) > 1));
    assert(palette.some((v) => v.every((x, i) => x === street[i])));
  }
}
