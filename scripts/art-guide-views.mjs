import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hash } from './art-water-strikes.mjs';

const scenes = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'];
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const luma = (p, i) => (p[i] * 54 + p[i + 1] * 183 + p[i + 2] * 19) / 256;
const delta = (p, i, j) => Math.max(...[0, 1, 2].map((k) => Math.abs(p[i + k] - p[j + k])));

function readFrame(root, key) {
  const name = join(root, 'drs-1', key);
  const { build, state } = read(name + '.trace.json');
  const { guide, regions, size, baseline, partialAlpha, repeat } = read(name + '.lights.json');
  const { boxes, digest } = read(name + '.drs.json');
  assert.equal(digest, hash(name + '-hud.png'));
  return {
    key,
    build,
    state,
    guide,
    regions,
    size,
    baseline,
    partialAlpha,
    repeat,
    boxes,
    digest,
    png: hash(name + '.png'),
  };
}

export function guideFrames(dir) {
  const frames = [];
  for (const id of scenes) {
    for (const backend of ['webgpu', 'webgl2']) {
      for (const scale of [1, 0.8]) {
        const key = id + '-' + backend + (scale === 1 ? '' : '-80');
        frames.push({ ...readFrame(dir, key), control: readFrame(join(dir, 'regions'), key) });
      }
    }
  }
  return frames;
}

// Keep all screen deltas in the archive. Pixels outside the projected
// bevels cannot come from a guide. Within them, require byte-exact RGB
// and identical coverage on a second independent visit.
function resolveGuide(view) {
  const { control } = view;
  for (const key of [
    'key',
    'build',
    'state',
    'size',
    'boxes',
    'digest',
    'baseline',
    'partialAlpha',
  ]) {
    assert.deepEqual(view[key], control[key], view.key + ' ' + key);
  }
  assert.equal(control.repeat.changed, 0);
  const regions = control.regions;
  assert.equal(regions.length, 18);
  for (const box of regions) {
    assert.equal(box.length, 4);
    assert(box.every(Number.isInteger) && box[0] < box[2] && box[1] < box[3]);
  }
  if (view.regions) assert.deepEqual(view.regions, regions);
  const inside = (row) => {
    const x = row[0] % view.size[0],
      y = Math.floor(row[0] / view.size[0]);
    return regions.some(([l, t, r, b]) => x >= l && x < r && y >= t && y < b);
  };
  const ink = view.guide.filter(inside),
    check = control.guide.filter(inside);
  const extra = [view.guide.length - ink.length, control.guide.length - check.length];
  if (extra.some(Boolean)) console.log(view.key, view.build.version, 'outside guides', extra);
  assert.deepEqual(ink, check, view.key + ' projected arrows');
  return { ...view, guide: ink };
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
  for (const [index, shot] of after.entries()) {
    const b = resolveGuide(shot),
      a = resolveGuide(before[index]);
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
