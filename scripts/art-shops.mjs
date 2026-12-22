import { riverTransition } from './river-transition.mjs';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

function pixels(sample, key) {
  const spans = sample.spans[key];
  const size = sample.width * sample.height;
  assert.equal(spans.length % 2, 0);
  const points = new Set();
  for (let i = 0; i < spans.length; i += 2) {
    const from = spans[i],
      to = spans[i + 1];
    assert(Number.isInteger(from) && Number.isInteger(to));
    assert(from >= 0 && from < to && to <= size && (i === 0 || spans[i - 1] < from));
    for (let p = spans[i]; p < spans[i + 1]; p++) points.add(p);
  }
  const { visible, projected, hidden } = sample.coverage[key];
  assert.equal(points.size, visible);
  assert(visible + hidden === projected && hidden >= 0 && projected <= size);
  return points;
}

function verifyRuns(sample) {
  for (const key of ['label', 'profile']) {
    let peak = 0,
      run = 0,
      pairs = 0;
    for (const [i, f] of sample.visible.entries()) {
      const p = sample.visible[i - 1];
      assert(f.area >= 8);
      if (p?.row === f.row && p.index + 1 === f.index && p[key] === f[key]) {
        pairs++;
        run++;
      } else run = 1;
      peak = Math.max(peak, run);
    }
    assert.deepEqual(sample[key], { peak, pairs });
  }
}

export function compareMasks(a, b) {
  verifyRuns(a);
  verifyRuns(b);
  assert.equal(a.width, b.width);
  assert.equal(a.height, b.height);
  const missing = {};
  for (const target of ['landmarks', 'cityHall', 'lights', 'street', 'guide', 'stop']) {
    const old = pixels(a, target),
      next = pixels(b, target);
    missing[target] = [...old].filter((i) => !next.has(i)).length;
  }
  const ok =
    b.label.peak <= 1 &&
    b.profile.peak <= 1 &&
    b.visible.length > 0 &&
    ['street', 'lights', 'guide', 'stop'].every((key) => missing[key] === 0) &&
    ['landmarks', 'cityHall'].every((key) => b.coverage[key].visible >= a.coverage[key].visible);

  return { missing, ok };
}
if (import.meta.main) {
  const [before, after, archive] = process.argv.slice(2);
  assert(before && after, 'Specify two art:city --shops capture directories');
  const read = (dir, name, suffix) =>
    JSON.parse(readFileSync(join(dir, name + '.' + suffix + '.json'), 'utf8'));
  let passed = true;
  const rows = [];
  for (const backend of ['webgpu', 'webgl2'])
    for (const view of ['broad', 'merge', 'parkway', 'old-city']) {
      const name = view + '-' + backend;
      const a = read(before, name, 'shops'),
        b = read(after, name, 'shops');
      const original = read(before, name, 'trace'),
        candidate = read(after, name, 'trace');
      const expected = process.argv.includes('--waterfront')
        ? riverTransition(original, candidate)
        : original.state;
      assert.deepEqual(expected, candidate.state, name + ' trajectory or camera changed');
      const { missing, ok } = compareMasks(a, b);
      console.log(name, a.profile.pairs + '→' + b.profile.pairs, missing, ok ? 'OK' : 'CHECK');
      rows.push({
        name,
        before: original.build,
        after: candidate.build,
        input: original.state.input,
        a,
        b,
        missing,
        ok,
      });
      passed &&= ok;
    }
  assert(passed, 'Store repetition or lost guide coverage');
  if (archive) writeFileSync(archive, gzipSync(JSON.stringify(rows)));
}
