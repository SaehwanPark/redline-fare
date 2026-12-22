// Re-render just the distant hall, passenger and streamed street groups
// independently. Input time is held at the original five pickup ticks.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { file, read } from './art-camera-views.mjs';
import { frame } from './art-sheets.mjs';
import { redraws, verifyPaving } from './art-boarding-repaint.mjs';
import { streetSamples, verifyPool } from './art-boarding-isolation.mjs';

const pool = 278 * 1280 + 562;

const layers = ['full', 'background', 'street', 'passenger', 'restored'];
const backends = ['webgpu', 'webgl2'];
const ticks = [410, 542, 610, 658, 846];
const rgb = (src, i) => Array.from(src.subarray(3 * i, 3 * i + 3));
const difference = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

function samples(rows, index) {
  const changes = new Map();
  for (const row of rows) {
    for (const [p, ...values] of row.samples[index].changes) {
      assert.equal(difference(values.slice(0, 3), values.slice(3)), 1);
      if (!changes.has(p)) changes.set(p, [values.slice(0, 3)]);
      const colours = changes.get(p);
      assert.deepEqual(colours[0], values.slice(0, 3));
      colours.push(values.slice(3));
    }
  }
  return changes;
}

function collect(dir, kind, api, tick, indices) {
  const root = join(dir, 'district-wide', kind);
  const prefix = 'old-city-' + api;
  const first = join(root, prefix + '-boarding-' + tick);
  const paths = layers.map((name) => first + '-' + name + '.png');
  // The DOM fare panel casts a shadow over the top-right edge of
  // the hall after boarding. Check both the canvas and composite.
  paths.push(first + '.png', first + '-ground.png');
  const bits = paths.map((path) => frame(path, 'null'));
  for (const image of bits) assert.equal(image.length, 1280 * 720 * 3);
  const pixels = indices.map((p) => [p, ...bits.map((src) => rgb(src, p))]);
  const { state } = read(root, prefix + '.boarding.json').find((s) => s.state.tick === tick);
  return {
    trace: read(root, prefix + '.trace.json'),
    state,
    files: paths.map((p) => file(p)),
    pixels,
  };
}

function inspect(probe, reference, i, indices, wide, paving, light) {
  const { files, trace, state, pixels } = probe;
  assert.deepEqual(trace, reference.trace);
  assert.deepEqual(state, reference.samples[i].state);
  assert.equal(files.length, layers.length + (wide ? 2 : 1));
  for (const hash of files) assert.match(hash, /^[0-9a-f]{64}$/);
  assert.deepEqual(
    pixels.map(([p]) => p),
    indices,
  );
  for (const row of pixels) {
    const [p, full, background, , passenger, restored] = row;
    assert.equal(row.length, files.length + 1);
    for (const sample of row.slice(1)) {
      assert.equal(sample.length, 3);
      assert(sample.every((n) => Number.isInteger(n) && n >= 0 && n < 256));
    }
    if (!(i === 0 && paving.has(p)) && !(light && p === pool)) {
      const y = Math.floor(p / 1280);
      assert(y >= 195 && y < 330 && p % 1280 >= 576 && p % 1280 < 1248);
      assert(difference(full, background) > 1, 'Outside the projected Independence Hall');
    }
    assert.deepEqual(passenger, full, 'Change on the boarding passenger');
    assert.deepEqual(restored, full, 'Unstable restoration');
  }
}

export function district(data, dir) {
  const { prior, all, pages, second } = data.series;
  const wide = all[0][0].trace.build.revision !== '31f17fa300db2cb86ab7d351d50038f8f52573f5';
  if (dir) data.series.district = [];
  const audit = data.series.district;
  let shared = 0,
    original = 0,
    current = 0;
  for (const [b, api] of backends.entries()) {
    const isolated = wide && streetSamples(data, dir, b, api);
    const paving = new Map();
    if (wide) {
      assert.equal(redraws(pages.prior[b], prior[b]).size, 0);
      const runs = [...data.firstBoarding[b], ...second[b], ...all[b]];
      for (const [p, pair] of redraws(pages.live[b], runs)) paving.set(p, pair);
    }
    for (const [i, tick] of ticks.entries()) {
      const previous = samples(prior[b], i);
      const live = samples(all[b], i);
      const positions = [...new Set([...previous.keys(), ...live.keys()])].sort((a, b) => a - b);
      if (dir)
        audit.push(['prior', 'live'].map((name) => collect(dir, name, api, tick, positions)));
      const pair = audit[b * 5 + i];
      assert.equal(pair.length, 2);
      const light = wide && b === 0 && tick === 658;
      if (light) assert(live.has(pool) && !previous.has(pool));
      inspect(pair[0], prior[b][0], i, positions, wide, paving, light);
      inspect(pair[1], all[b][0], i, positions, wide, paving, light);
      if (!i) for (const p of paving.keys()) assert(positions.includes(p));
      for (const [k, p] of positions.entries()) {
        const a = pair[0].pixels[k],
          c = pair[1].pixels[k];
        if (light && p === pool) {
          verifyPool(a, c, isolated[1], live.get(p));
          current++;
          continue;
        }
        // Behind the brick facade there may be a new light. At its front
        // both ZIPs must agree, even with every street prop suppressed.
        if (!i && paving.has(p)) verifyPaving(a, c, paving.get(p));
        else assert.deepEqual(a[1], c[1]);
        assert.deepEqual(a[3], c[3]);
        assert(difference(a[6], c[6]) <= 1);
        for (const colours of [previous.get(p), live.get(p)]) {
          if (!colours) continue;
          for (const colour of colours) {
            assert(difference(colour, a[6]) <= 1, 'Different from 1.38.0 HUD capture');
            assert(difference(colour, c[6]) <= 1, 'Different from 1.39.0 HUD capture');
          }
        }
        if (!previous.has(p)) current++;
        else if (!live.has(p)) original++;
        else shared++;
      }
    }
  }
  assert.equal(audit.length, 10);
  console.log('Hall control, backend × tick × pixel', { shared, original, current });
}
