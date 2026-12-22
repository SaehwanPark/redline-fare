// These controls are taken in separate browser sessions. Keep the whole
// three-point trace so a colour sampled while hiding one object cannot
// stand in for the original view or its restoration.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { file, read } from './art-camera-views.mjs';

const approach = [
  [555, 275],
  [566, 276],
  [1154, 332],
];
const stop = [
  [561, 278],
  [562, 278],
  [563, 278],
];
const rgb = (pixel) => pixel.slice(0, 3);

function load(root, api, role, tick) {
  const dir = tick === 410 ? 'pickup-isolation' : 'pickup-align';
  const subject = join(root, dir, role, 'old-city-' + api);
  const stem = subject + '-boarding-' + tick;
  const { state } = read(subject + '.boarding.json').find((s) => s.state.tick === tick);
  return {
    trace: read(subject + '.trace.json'),
    state,
    png: file(stem + '.png'),
    ...read(stem + '-points.json'),
  };
}

function stable(samples, length) {
  assert.equal(samples.length, length);
  for (const sample of samples) assert.deepEqual(sample, samples[0]);
}

function inspect(frame, reference, index) {
  const { points, original, before, layers, street, restored } = frame;
  assert.deepEqual(frame.trace, reference[0].trace);
  assert.deepEqual(frame.state, reference[0].samples[index].state);
  assert(reference.some((r) => r.samples[index].png === frame.png));
  assert.deepEqual(points, index ? stop : approach);
  assert.deepEqual(original, Array(17).fill(true));
  assert.equal(layers.length, 17);
  stable(before, 120);
  stable(street, 120);
  assert.deepEqual(restored, before);
  for (const group of [before, street, ...layers]) {
    if (group !== before && group !== street) assert.equal(group.length, 12);
    for (const row of group) {
      assert.equal(row.length, 3);
      for (const pixel of row) {
        assert.equal(pixel.length, 4);
        assert.equal(pixel[3], 255);
        assert(pixel.every((v) => Number.isInteger(v) && v >= 0 && v <= 255));
      }
    }
  }
}

// At the boarding stop the asphalt light changed between releases.
// Require the same underlying surface and an independent origin for
// both endpoint colours. Never use the inter-release change as a bound.
export function verifyPool(previous, current, isolated, colours) {
  const [a, b] = isolated;
  assert.deepEqual(previous[3], current[3]);
  assert.notDeepEqual(previous[1], current[1]);
  for (const [probe, row] of [
    [a, previous],
    [b, current],
  ]) {
    const [, full, background, bare, passenger, restored, page] = row;
    assert.notDeepEqual(full, bare);
    assert.deepEqual(rgb(probe.before[0][1]), full);
    for (const point of [background, passenger, restored, page]) assert.deepEqual(point, full);
    for (const frame of [...probe.street, ...probe.layers[11]])
      assert.deepEqual(rgb(frame[1]), bare);
    for (const frame of probe.layers[16]) assert.deepEqual(rgb(frame[1]), full);
  }
  const palette = [current[1], current[7]];
  assert.notDeepEqual(...palette);
  const keys = (values) => [...new Set(values.map((v) => v.join(',')))].sort();
  assert.deepEqual(keys(colours), keys(palette));
  assert.deepEqual(keys([current[1], ...b.layers[0].map((r) => rgb(r[1]))]), keys(palette));
}

export function streetSamples(data, dir, backend, api) {
  const { series, firstBoarding } = data;
  const runs = [...firstBoarding[backend], ...series.second[backend], ...series.all[backend]];
  const sources = [series.prior[backend], runs];
  if (dir) {
    if (!backend) series.isolation = [];
    series.isolation.push(
      [410, 658].map((tick) => ['prior', 'live'].map((role) => load(dir, api, role, tick))),
    );
  }
  const pair = series.isolation[backend];
  assert.equal(pair.length, 2);
  for (const [index, capture] of pair.entries()) {
    assert.equal(capture.length, 2);
    capture.forEach((probe, i) => inspect(probe, sources[i], index ? 3 : 0));
  }
  return pair;
}
