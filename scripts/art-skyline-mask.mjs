// One bit per screen pixel. Keep spatial evidence so a moved arch cannot
// pass on area. The skyline threshold is eight codes in any channel.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { join } from 'node:path';
import { frame } from './art-sheets.mjs';
import { file, read } from './art-camera-views.mjs';

export const sites = ['mirror-sky', 'mirror-dusk', 'mirror-span'];
export const layers = ['hidden', 'noSteel', 'noCity'];
const pixels = 1280 * 720;
const bits = Array.from({ length: 256 }, (_, i) => i.toString(2).split('1').length - 1);

export function measure(full, alternative, threshold = 8) {
  assert.equal(full.length, pixels * 3);
  assert.equal(alternative.length, full.length);
  let peak = 0,
    changed = 0;
  const mask = Buffer.alloc(pixels >> 3);
  for (let i = 0; i < pixels; i++) {
    const j = i * 3;
    const d = Math.max(
      Math.abs(full[j] - alternative[j]),
      Math.abs(full[j + 1] - alternative[j + 1]),
      Math.abs(full[j + 2] - alternative[j + 2]),
    );
    if (d) changed++;
    if (d >= threshold) mask[i >> 3] |= 1 << (i % 8);
    peak = Math.max(peak, d);
  }
  return { changed, peak, mask: mask.toString('base64') };
}

export function capture(root, control = false, isolated = false) {
  const manifest = read(root, 'candidate.json');
  assert.equal(file(root, 'sample.zip'), manifest.zip);
  const views = sites.flatMap((s) =>
    (control ? ['webgl2'] : ['webgpu', 'webgl2']).map((backend) => {
      const key = s + '-' + backend;
      const dir = join(
        root,
        control ? 'skyline-control' : isolated ? 'skyline-isolated' : 'skyline',
      );
      const view = read(dir, key + '.json');
      assert.equal(view.key, key);
      for (const sample of view.frames) {
        const base = join(dir, key + '-' + sample.frame + '-');
        for (const label of ['hud', 'full', ...layers, 'again'])
          assert.equal(sample.images[label], file(base + label + '.png'));
        const rgb = (label) => frame(base + label + '.png', 'null');
        const full = rgb('full');
        sample.deltas = Object.fromEntries(
          [...layers, 'again'].map((label) => [label, measure(full, rgb(label))]),
        );
      }
      console.log(manifest.version, key, view.frames.length, 'frames');
      return view;
    }),
  );
  return { manifest, views };
}

export function decode({ peak, mask, changed }, threshold = 8) {
  assert(Number.isInteger(peak) && peak >= 0 && peak <= 255);
  assert(Number.isInteger(changed) && changed >= 0 && changed <= pixels);
  assert.equal(peak === 0, changed === 0);
  const data = Buffer.from(mask, 'base64');
  assert.equal(data.length, pixels / 8);
  const count = data.reduce((n, b) => n + bits[b], 0);
  assert(count <= changed);
  assert.equal(count === 0, peak < threshold);
  return { count, data };
}
function unmatched(a, b) {
  let lost = 0;
  for (let k = 0; k < a.length; k++) {
    if ((a[k] & ~b[k]) === 0) continue;
    for (let bit = 0; bit < 8; bit++) {
      if (!(a[k] & ~b[k] & (1 << bit))) continue;
      const p = (k << 3) + bit;
      const x = p % 1280;
      let found = false;
      for (let y = -1; y <= 1 && !found; y++)
        for (let dx = -1; dx <= 1; dx++) {
          const near = p + 1280 * y + dx;
          if (x + dx < 0 || x + dx >= 1280 || near < 0 || near >= pixels) continue;
          if (b[near >> 3] & (1 << (near % 8))) found = true;
        }
      if (!found) lost++;
    }
  }
  return lost;
}

// A silhouette newly revealed by street fading must already exist in
// the same place in the previous ZIP with the street hidden. Never
// compensate for a lost pixel with a gain elsewhere.
export function revealed(original, current, unobstructed, threshold = 8) {
  const a = decode(original, threshold),
    b = decode(current, threshold);
  const c = decode(unobstructed, threshold);
  assert(a.count > 0 && b.count >= a.count);
  for (let i = 0; i < a.data.length; i++) {
    assert.equal(a.data[i] & ~b.data[i], 0, 'Lost an original silhouette sample');
    assert.equal(b.data[i] & ~a.data[i] & ~c.data[i], 0, 'Change outside the original silhouette');
  }
  return b.count - a.count;
}

export function visibility(observed, reference, absent, cross = false, street) {
  const { changed, peak } = observed.again;
  assert(changed <= 128 && peak <= 1, 'unstable same frame');
  assert.equal(decode(observed.again).count, 0);
  return layers.map((label) => {
    const actual = decode(observed[label]);
    const expected = decode(reference[label]);
    assert(expected.count >= 500, label + ' positive control');
    if (absent) {
      assert.equal(actual.count, 0);
      return [0, 0];
    }
    const intersection = actual.data.reduce((n, b, i) => n + bits[b & expected.data[i]], 0);
    const overlap = intersection / (actual.count + expected.count - intersection);
    // The two graphics APIs use different raster samples on thin edges.
    // Keep the exact per-layer overlap of this comparison in the report.
    // Apply the layer check on the independent reference for that API.
    if (street && label === 'noSteel') {
      const gain = revealed(reference[label], observed[label], street[label]);
      if (gain) console.log('Newly exposed steel', gain, 'IoU', overlap);
    } else if (!cross) assert(overlap >= 0.999, label + ' same renderer ' + overlap);
    else if (label === 'hidden') assert(overlap >= 0.95, label + ' overall ' + overlap);
    const missing = unmatched(expected.data, actual.data);
    const extra = unmatched(actual.data, expected.data);
    assert(
      missing < expected.count * 0.01 && extra < actual.count * 0.01,
      label + ' missing component',
    );
    return [actual.count, overlap, missing, extra];
  });
}
