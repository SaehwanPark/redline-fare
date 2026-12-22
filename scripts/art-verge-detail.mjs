import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { join } from 'node:path';
import { backends, file, read } from './art-camera-views.mjs';
import { frame } from './art-sheets.mjs';

const width = 1280,
  pixels = width * 720;
function light(path) {
  const data = frame(path, 'null');
  assert.equal(data.length, pixels * 3);
  const y = Buffer.alloc(pixels);
  for (let i = 0; i < pixels; i++) {
    const k = i * 3;
    y[i] = (54 * data[k] + 183 * data[k + 1] + 19 * data[k + 2] + 128) >> 8;
  }
  return y;
}

// Derive a single mask from the reference image. Keep the selection fixed
// even if the new ground starts to blend into its background.
export function slopeFrames(previous, current) {
  return backends.map((gpu, index) => {
    const stem = 'slope-' + gpu;
    const mask = Buffer.alloc(pixels);
    return [previous, current].map((dir, i) => {
      if (i === 0 && Array.isArray(previous)) {
        const baseline = previous[index][0];
        assert.equal(Buffer.from(baseline.selection, 'base64').copy(mask), pixels);
        return baseline;
      }
      const path = join(dir, stem),
        hidden = path + '-hidden.png';
      const y = light(path + '.png'),
        background = light(hidden);
      for (let p = 0; p < pixels; p++) {
        if (i === 0) mask[p] = Number(Math.abs(y[p] - background[p]) >= 8);
        if (!mask[p]) y[p] = background[p] = 0;
      }
      return {
        ...read(path + '.json'),
        image: file(path + '.png'),
        hidden: file(hidden),
        selection: i === 0 ? mask.toString('base64') : undefined,
        y: y.toString('base64'),
        background: background.toString('base64'),
      };
    });
  });
}

export function slopeDetail({ detail, slope, close }) {
  assert.equal(detail.length, backends.length);
  for (const [index, pair] of detail.entries()) {
    const mask = Buffer.from(pair[0].selection, 'base64');
    assert.equal(mask.length, pixels);
    const [reference, current] = pair.map((sample, i) => {
      const control = i === 0 ? slope[index] : close[index][1];
      for (const field of ['build', 'pose', 'chrome'])
        assert.deepEqual(sample[field], control[field]);
      const y = Buffer.from(sample.y, 'base64'),
        background = Buffer.from(sample.background, 'base64');
      assert.equal(y.length, pixels);
      assert.equal(background.length, pixels);
      if (i === 0)
        for (let p = 0; p < pixels; p++)
          assert.equal(mask[p], Number(Math.abs(y[p] - background[p]) >= 8));
      return y;
    });
    // Five-pixel horizontal and vertical runs must both be inside the
    // receiver mask. Measure local contrast two pixels from the centre.
    const cross = [1, -1, width, -width];
    const energy = (y, p) =>
      Math.abs(4 * y[p] - y[p - 2] - y[p + 2] - y[p - 2 * width] - y[p + 2 * width]);
    let points = 0,
      difference = 0,
      old = 0,
      now = 0;
    for (let p = 2 * width; p < pixels - 2 * width; p++) {
      const x = p % width;
      if (
        !mask[p] ||
        x < 2 ||
        x >= width - 2 ||
        cross.some((k) => !mask[p + k] || !mask[p + 2 * k])
      )
        continue;
      points++;
      difference += Math.abs(reference[p] - current[p]);
      old += energy(reference, p);
      now += energy(current, p);
    }
    assert(points > 60000 && old > 0);
    console.log(backends[index], {
      points,
      meanChange: difference / points,
      reference: old / points,
      current: now / points,
      ratio: now / old,
    });
    assert(now > old * 0.8 && now < old * 1.2);
  }
}
