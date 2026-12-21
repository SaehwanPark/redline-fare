import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hash } from './art-water-strikes.mjs';

const scenes = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'];
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const luma = (p, i) => (p[i] * 54 + p[i + 1] * 183 + p[i + 2] * 19) / 256;
const delta = (p, i, j) => Math.max(...[0, 1, 2].map((k) => Math.abs(p[i + k] - p[j + k])));

export function guideFrames(dir) {
  const frames = [];
  for (const id of scenes) {
    for (const backend of ['webgpu', 'webgl2']) {
      for (const scale of [1, 0.8]) {
        const key = id + '-' + backend + (scale === 1 ? '' : '-80');
        const name = join(dir, 'drs-1', key);
        const { build, state } = read(name + '.trace.json');
        const { guide, size, baseline, partialAlpha, repeat } = read(name + '.lights.json');
        const { boxes, digest } = read(name + '.drs.json');
        assert.equal(digest, hash(name + '-hud.png'));
        frames.push({
          key,
          build,
          state,
          guide,
          size,
          baseline,
          partialAlpha,
          repeat,
          boxes,
          digest,
          png: hash(name + '.png'),
        });
      }
    }
  }
  return frames;
}

function measure(view, crop) {
  const { key, guide, state, size, baseline, partialAlpha, repeat } = view;
  const scale = key.endsWith('-80') ? 0.8 : 1;
  assert.equal(state.scenario.scale, scale);
  assert.deepEqual(size, [1280 * scale, 720 * scale]);
  assert(baseline.calls > 0 && baseline.calls <= 100);
  assert.equal(partialAlpha, 0);
  assert.equal(repeat.changed, 0);
  let count = 0,
    sum = 0,
    bright = 0,
    border = 0;
  const faces = [];
  let last = -1;
  for (const p of guide) {
    const i = p[0];
    assert.equal(p.length, 10);
    assert(Number.isInteger(i) && i > last && i < size[0] * size[1]);
    last = i;
    const x = (i % size[0]) / scale,
      y = Math.floor(i / size[0]) / scale;
    if (crop && (x < 610 || x >= 694 || y < 258 || y >= 326)) continue;
    const diff = luma(p, 1) - luma(p, 4);
    if (Math.abs(diff) >= 8) count++;
    sum += Math.abs(diff);
    if (diff >= 8) bright++;
    if (diff <= -8) border++;
    if (delta(p, 7, 4) > 1) faces.push([i, ...p.slice(4)]);
  }
  return { count, sum, bright, border, faces };
}

export function compareGuides(before, after, build) {
  assert.equal(before.length, 24);
  assert.equal(after.length, 24);
  const ids = new Set(),
    fail = [];
  for (const [index, b] of after.entries()) {
    const a = before[index];
    assert.equal(a.key, b.key);
    ids.add(a.key);
    assert.equal(a.build.version, '1.31.0');
    assert.deepEqual(b.build, build);
    assert.deepEqual(a.state, b.state);
    assert.deepEqual(a.boxes, b.boxes);
    assert.equal(a.digest, b.digest);
    for (const crop of a.key.startsWith('S6-') ? [false, true] : [false]) {
      const old = measure(a, crop),
        now = measure(b, crop);
      const key = a.key + (crop ? '-crest' : '');
      const pairs = old.faces;
      const same =
        now.faces.length === pairs.length &&
        now.faces.every(
          (row, k) =>
            row[0] === pairs[k][0] &&
            row.every((v, j) => j === 0 || Math.abs(v - pairs[k][j]) <= 1),
        );
      console.log(
        key,
        'face',
        pairs.length,
        now.faces.length,
        same,
        'visible',
        old.count,
        now.count,
        'darker',
        old.border,
        now.border,
        'light',
        old.bright,
        now.bright,
        'total',
        Math.round(old.sum),
        Math.round(now.sum),
      );
      // A wider bevel must leave the colour pass intact and retain
      // resolvable pixels. At the South crest demand a measurable gain.
      if (
        !same ||
        !pairs.length ||
        old.count === 0 ||
        now.count < old.count ||
        now.sum < old.sum * (crop ? 1.05 : 0.985)
      )
        fail.push(key);
    }
  }
  assert.equal(ids.size, 24);
  assert.deepEqual(fail, []);
}
