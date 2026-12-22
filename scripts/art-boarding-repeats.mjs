// Preserve the first eight complete runs. For unmodified launches report
// the earliest consecutive pairs and the stricter four-run search. In a
// separate test replay the exact eight-run texture order twice on both APIs.
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fromReference, hallAtlas } from './art-boarding-atlas.mjs';
import { district } from './art-boarding-detail.mjs';
import { initialPages } from './art-boarding-repaint.mjs';
import { orderedTakes, verifyOrder } from './art-boarding-maps.mjs';
import { changesAtRest, verifySwaps } from './art-boarding-swaps.mjs';
import { sha } from './art-camera-views.mjs';
import { verifyOutside } from './art-pixel-changes.mjs';
import { packed } from './art-water-strikes.mjs';
import { collectBoarding, verifyBoarding, verifyFirst } from './art-street-views.mjs';

// These queues ran independently. Do not join the last exposure in
// one to the first in another, or put a later replay before an earlier one.
const initial = [48, 144, 48, 48, 48];
const required = initial.reduce((a, b) => a + b, 0);
function queues(count) {
  // Include every capture. A new queue must be complete even if a
  // matching sequence appeared before the queue ended.
  const extra = (count - required) / 48;
  assert(Number.isSafeInteger(extra) && extra >= 0, 'Incomplete boarding queue');
  return [...initial, ...Array(extra).fill(48)];
}
const plain = (series) =>
  series.map((runs) =>
    runs.map(({ trace, samples }) => ({
      trace,
      samples: samples.map(({ changes, ...rest }) => {
        assert(Array.isArray(changes));
        return rest;
      }),
    })),
  );

function block(source, start) {
  return source.map((api) => api.slice(start, start + 4));
}

function intervals(paths) {
  const times = paths.flatMap((path) =>
    [1, 2].map((i) => {
      return ['webgpu-boarding-410', 'webgl2-boarding-846'].map((key) =>
        Math.round(statSync(join(path, 'boarding-' + i, 'old-city-' + key + '.png')).mtimeMs),
      );
    }),
  );
  return relativeTimes(times);
}

export function relativeTimes(times) {
  // The longest queue may have started first, irrespective of folder names.
  const origin = Math.min(...times.map(([start]) => start));
  return times.map((pair) => pair.map((ms) => ms - origin));
}

function locate(first, second, all, times) {
  assert.equal(times.length, all[0].length);
  assert.deepEqual(times, relativeTimes(times));
  const starts = [],
    candidates = [];
  let base = 0;
  for (const span of queues(times.length)) {
    for (let i = base; i < base + span; i++) {
      const [start, end] = times[i];
      assert(Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && end > start);
      if (i > base) assert(times[i - 1][1] <= start, 'Changed boarding order');
      if (i + 2 <= base + span) candidates.push(i);
      if (i + 4 <= base + span) starts.push(i);
    }
    base += span;
  }
  const chronological = (a, b) => times[a][0] - times[b][0];
  starts.sort(chronological);
  candidates.sort(chronological);
  const match = (target, after) =>
    starts.find((i) => times[i][0] >= after && isDeepStrictEqual(block(all, i), target));
  const a = match(plain(first), 0);
  const b = a === undefined ? undefined : match(plain(second), times[a + 3][1]);
  return { blocks: [a ?? null, b ?? null], candidates };
}

// As in 1.38.0, allow A-B-B-A. Reverse both APIs together or neither.
// A pair must be consecutive in one queue. A new pair cannot overlap the
// previous pair in wall time even when it comes from another queue.
function nativePairs(target, all, times, candidates) {
  let end = 0;
  return [0, 2, 4, 6].map((k) => {
    const expected = target.map((runs) => runs.slice(k, k + 2));
    const reverse = expected.map((runs) => runs.toReversed());
    for (const i of candidates) {
      if (times[i][0] < end) continue;
      const given = all.map((runs) => runs.slice(i, i + 2));
      const reversed = !isDeepStrictEqual(given, expected);
      if (reversed && !isDeepStrictEqual(given, reverse)) continue;
      end = times[i + 1][1];
      return { start: i, reversed };
    }
    assert.fail('Missing unmodified pickup pair at ' + k);
  });
}

function mappedShots(sequence) {
  return [0, 1].map((b) =>
    sequence.map((pair) => {
      const { trace, samples } = pair[b];
      return { trace, samples };
    }),
  );
}

function group(paths, anchor, cache) {
  const parts = paths.map((path) => collectBoarding(path, anchor, cache));
  return parts[0].map((_, i) => parts.flatMap((part) => part[i]));
}

function digest(
  first,
  { second, all, prior, times, maps, district, pages, isolation, ordered, pairs, swaps },
) {
  const inputs = [first, second, all, prior, times, maps, district];
  if (pages) inputs.push(pages);
  if (isolation) inputs.push(isolation, ordered, pairs, swaps);
  return sha(JSON.stringify(inputs));
}

export function boardingTakes(dir) {
  const first = join(dir, 'first-boarding');
  const next = join(dir, 'boarding-3');
  const cache = new Map();
  const firstBoarding = group([first, dir], first, cache);
  const second = group([next, join(dir, 'boarding-4')], next, cache);
  const folders = (name, length) =>
    Array.from({ length }, (_, i) => join(dir, name, String(1 + i)));
  const ids = readdirSync(join(dir, 'boarding-series')).filter((s) => /^\d+$/.test(s));
  queues(ids.length * 2);
  const paths = folders('boarding-series', ids.length);
  const times = intervals(paths);
  const all = group(paths, first, cache);
  const control = folders('boarding-prior', 12);
  const prior = group(control, control[0], cache);
  const runs = plain(all);
  const { blocks: starts, candidates } = locate(firstBoarding, second, runs, times);
  const pairs = nativePairs(
    plain(firstBoarding.map((api, i) => [...api, ...second[i]])),
    runs,
    times,
    candidates,
  );
  const ordered = orderedTakes(dir);
  const boarding = block(mappedShots(ordered[0]), 0);
  const pages = {
    prior: initialPages(control),
    live: initialPages([first, dir, next, join(dir, 'boarding-4'), ...paths]),
  };
  const series = { second, prior, all, starts, times, pages, ordered, pairs };
  return { firstBoarding, boarding, series };
}

// Index full five-frame PNG tuples and every sparse difference, not just
// the number of changed pixels. Even a one-step secondary difference
// must be verified against the independent hall controls in district().
function variants(rows, anchor, count) {
  verifyFirst(rows, anchor, count);
  const groups = new Map();
  const names = new Map();
  for (const row of rows) {
    const pattern = row.samples.map((s) => s.changes);
    const key = JSON.stringify(pattern);
    const tuple = row.samples.map((s) => s.png).join('');
    if (!names.has(tuple)) names.set(tuple, key);
    assert.equal(names.get(tuple), key, 'Inconsistent RGB measurements for a single PNG tuple');
    if (!groups.has(key)) groups.set(key, { pattern, row, seen: 0 });
    const group = groups.get(key);
    assert.deepEqual(row, group.row, 'Inconsistent PNG or clock within a boarding variant');
    group.seen++;
  }
  const distinct = [...groups.values()];
  verifyPairs(distinct);
  return distinct;
}

const inverse = (frames) =>
  frames.map((rows) => rows.map(([p, r, g, b, x, y, z]) => [p, x, y, z, r, g, b]));

// Two colours one step either side of a reference can be two steps
// apart. Reconstruct A→B for every distinct pair, including singletons.
export function verifyPairs(groups) {
  let peak = 0;
  for (const [i, a] of groups.entries()) {
    const back = inverse(a.pattern);
    for (const b of groups.slice(i + 1)) {
      const frames = fromReference(b.pattern, back);
      for (const [j, delta] of frames.entries()) {
        verifyOutside(delta);
        assert.equal(delta.length === 0, a.row.samples[j].png === b.row.samples[j].png);
        peak = Math.max(peak, delta.length);
      }
    }
  }
  console.log('Complete pickup tuples', groups.length, 'maximum pair difference', peak);
}

function primary(groups) {
  const flat = (group) => group.pattern.every((r) => r.length === 0);
  assert(groups.some((group) => flat(group) && group.seen >= 2));
  const repeated = groups.filter((group) => !flat(group) && group.seen >= 2);
  assert(repeated.length > 0);
  return repeated.sort((a, b) => b.seen - a.seen)[0].pattern;
}

function controls(history, fresh, current) {
  const other = plain(fresh);
  const offsets = [];
  for (const [i, original] of history.entries()) {
    for (const accepted of original)
      assert(
        other[i].some((row) => isDeepStrictEqual(row, accepted)),
        'Missing 1.38.0 control',
      );
    const base = variants(fresh[i], other[i][0], 24);
    const originalDelta = primary(base);
    const reversed = inverse(originalDelta);
    const actual = primary(current[i]);
    assert(
      isDeepStrictEqual(actual, originalDelta) || isDeepStrictEqual(actual, reversed),
      'Different recurring background colours from the control',
    );
    offsets.push(isDeepStrictEqual(actual, reversed) ? originalDelta : null);
    console.log(
      'Boarding variants',
      i,
      base.map((g) => g.seen),
      current[i].map((g) => g.seen),
    );
  }
  const failure = packed('docs/metrics/1.39.0-motion/withdrawn-C4.json.gz');
  assert.equal(failure.run, 18);
  assert.equal(failure.tick, 410);
  assert.deepEqual(failure.input, other[0][0].trace);
  assert(other[0].some((sample) => sample.samples[0].png === failure.png));
  assert.deepEqual(failure.initial, { changed: 0, peak: 0, sum: 0 });
  assert.deepEqual(failure.rejected, { changed: 2, peak: 11.8203125, sum: 29.47265625 });
  assert.match(failure.log, /^[0-9a-f]{64}$/);
  return offsets;
}

export function verifyAdditional(data, dir) {
  const {
    series: { all, prior },
    firstBoarding,
  } = data;
  const anchor = plain(firstBoarding);
  const current = all.map((rows, i) => variants(rows, anchor[i][0], rows.length));
  const offsets = controls(packed('docs/metrics/1.38.0-streets.json.gz').boarding, prior, current);
  district(data, dir);
  return offsets;
}

export function verifySeries(data, dir) {
  const { firstBoarding, boarding, run, series } = data;
  const { second, all, starts, prior } = series;
  const repeats = series.times.length;
  assert.deepEqual(
    all.map((runs) => runs.length),
    [repeats, repeats],
  );
  assert.deepEqual(
    prior.map((runs) => runs.length),
    [24, 24],
  );
  const raw = plain(all);
  const { blocks, candidates } = locate(firstBoarding, second, raw, series.times);
  assert.deepEqual(blocks, starts);
  const retired = all[0][0].trace.build.revision === '31f17fa300db2cb86ab7d351d50038f8f52573f5';
  verifyBoarding(boarding, run, firstBoarding);
  if (retired) {
    assert(starts.every(Number.isInteger));
    assert.deepEqual(block(raw, starts[0]), boarding);
  }
  for (const [i, start] of starts.entries()) {
    if (start !== null) verifyBoarding(block(raw, start), run, i ? second : firstBoarding);
  }
  const offsets = verifyAdditional(data, dir);
  hallAtlas(series, dir, offsets);
  if (!retired) {
    const target = plain(firstBoarding.map((api, i) => [...api, ...second[i]]));
    assert.deepEqual(nativePairs(target, raw, series.times, candidates), series.pairs);
    verifyOrder(series.ordered, series.maps, target, raw);
    for (const sequence of series.ordered) {
      const shots = mappedShots(sequence);
      assert.deepEqual(block(shots, 0), boarding);
      verifyBoarding(block(shots, 4), run, second);
    }
    if (dir) series.swaps = changesAtRest(dir, series.maps);
    verifySwaps(series.swaps, series.maps, series.isolation);
    console.log(
      'Unmodified pair starts',
      series.pairs.map(({ start, reversed }) => [start + 9, reversed]),
    );
  }
  if (dir) series.digest = digest(firstBoarding, series);
  else assert.equal(digest(firstBoarding, series), series.digest);
  console.log(
    8 + repeats,
    'complete boarding runs. Contiguous four-run repeats without map control',
    starts.map((i) => (i === null ? 'not found' : i + 9)),
  );
}
