import { mkdirSync, readFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import assert from 'node:assert/strict';
import { compareMasks } from './art-shops.mjs';
import { contactSheet, frame } from './art-sheets.mjs';
import { hash, packed } from './art-water-strikes.mjs';
import { sha } from './art-camera-views.mjs';
import { differences, verifyOutside } from './art-pixel-changes.mjs';

const methods = ['WebGPU', 'WebGL2'];

// Three fixed crops from the 1.31.0 sweep. Include the unlit lamps in
// the capture so a brighter housing cannot stand in for a red aspect.
const lenses = [
  [12, 679, 215, 12, 34, 13],
  [54, 697, 209, 16, 44, 17],
  [81, 846, 19, 100, 190, 75],
];
function signals(root) {
  return methods.flatMap((backend) =>
    lenses.map(([mark, x, y, w, h]) => {
      const path = join(root, 'stripes', backend + '-stripe-market-' + mark + '.png');
      const rgb = frame(path, 'crop=' + [w, h, x, y].join(':'));
      assert.equal(rgb.length, 3 * w * h);
      return { backend, mark, png: hash(path), rgb: rgb.toString('base64') };
    }),
  );
}
function checkSignals(reference, run) {
  function measure(sample, backend, [mark, , , w, h, split]) {
    let sum = 0,
      count = 0,
      falseRed = 0;
    const drive = sample.drives[methods.indexOf(backend)];
    const row = sample.lights.find((r) => r.mark === mark && r.backend === backend);
    assert.equal(row.png, drive.views[3].frames.find((f) => f.frame === mark).png);
    const data = Buffer.from(row.rgb, 'base64');
    assert.equal(data.length, 3 * w * h);
    for (let k = 0; k < data.length; k += 3) {
      const red = data[k],
        chroma = red - Math.max(data[k + 1], data[k + 2]);
      if (red <= 135 || chroma <= 70) continue;
      if (k >= 3 * w * split) falseRed++;
      else {
        count++;
        sum += chroma;
      }
    }
    assert.equal(falseRed, 0);
    assert(count > 24);
    return { count, sum };
  }
  for (const backend of methods)
    for (const crop of lenses) {
      const a = measure(reference, backend, crop),
        b = measure(run, backend, crop);
      assert(b.count + 1 >= a.count * 0.9 && b.sum >= a.sum * 0.9);
      console.log(backend, crop[0], 'red lens:', a, b);
    }
}

const blocks = ['broad', 'merge', 'parkway', 'old-city'].flatMap((name) =>
  methods.map((b) => name + '-' + b.toLowerCase()),
);
function fixedViews(root, selected = blocks) {
  return selected.map((key) => {
    const load = (suffix) =>
      JSON.parse(readFileSync(join(root, 'fixed', key + '.' + suffix + '.json'), 'utf8'));
    return { key, trace: load('trace'), masks: load('shops') };
  });
}
function checkSight(reference, run) {
  // The wider historical comparison permits a more detailed skyline.
  // Here the camera, buildings and street layout are unchanged. Require
  // every previously visible pixel, including the landmark outlines.
  const cameraRevision = 'b086436e2ea29a263c858c8a7395071c5d54b72e';
  for (const [i, key] of blocks.entries()) {
    const a = reference.blocks[i],
      b = run.blocks[i];
    assert.equal(a.key, key);
    assert.equal(b.key, key);
    assert.deepEqual(a.trace.build, { ...reference.drives[0].build, cameraRevision });
    assert.deepEqual(b.trace.build, { ...run.drives[0].build, cameraRevision });
    assert.deepEqual(a.trace.state, b.trace.state);
    const { ok, missing } = compareMasks(a.masks, b.masks);
    assert(ok && Object.values(missing).every((n) => n === 0), key + ' ' + JSON.stringify(missing));
  }
  console.log(blocks.length, 'fixed city views, no newly hidden targets');
}

// Consecutive calls to replayKeys run faster than the DOM clock. Run
// both captures through the actual HUD and keep their independent PNG
// digests, the passenger mask and the speed at each recorded position.
function collectBoarding(root, compare, cache = new Map()) {
  return methods.map((backend) =>
    [1, 2].map((pass) => {
      const path = join(root, 'boarding-' + pass, 'old-city-' + backend.toLowerCase());
      const read = (suffix) => JSON.parse(readFileSync(path + '.' + suffix + '.json', 'utf8'));
      return {
        trace: read('trace'),
        samples: read('boarding').map(({ state, light }) => {
          const suffix = '-boarding-' + state.tick + '.png';
          const image = path + suffix;
          const reference =
            compare && join(compare, 'boarding-1', 'old-city-' + backend.toLowerCase() + suffix);
          const png = hash(image);
          const anchor = reference && hash(reference);
          const key = anchor && anchor + png;
          if (key && !cache.has(key))
            cache.set(key, anchor === png ? [] : differences(reference, image));
          return {
            state,
            backend: light.backend,
            person: light.human?.changed ?? 0,
            png,
            ...(key ? { changes: cache.get(key) } : {}),
          };
        }),
      };
    }),
  );
}
// Require the entire five-image RGB residual pattern, including every
// coordinate and both colour triples, to have been observed before.
function compareBoardingPixels(first, index) {
  const prior = packed('docs/metrics/1.38.0-streets.json.gz').firstBoarding[index];
  const pattern = (r) => r.samples.map((s) => s.changes);
  const known = prior.map(pattern);
  if (index === 0) {
    // The two original WebGPU runs were identical. The second backdrop
    // appeared six times on the 1.38.0 ZIP in a separate 24-run control
    // recorded before the final build. Pin that entire control, including
    // all PNGs, traces and RGB tuples, independently of the new samples.
    const controls = packed('docs/metrics/1.39.0-motion/withdrawn-boarding.json.gz').series
      .prior[0];
    assert.equal(
      sha(JSON.stringify(controls)),
      '052e8dd37f899787ee9118c0a7c77240e4d0cd1af70446e919f8f840ae986af8',
    );
    const extra = controls.map(pattern).filter((frames) => frames.some((rows) => rows.length));
    assert.equal(extra.length, 6);
    for (const frames of extra) assert.deepEqual(frames, extra[0]);
    known.push(extra[0]);
  }
  for (const images of known.slice()) {
    known.push(images.map((rows) => rows.map(([p, r, g, b, x, y, z]) => [p, x, y, z, r, g, b])));
  }
  for (const group of first) {
    assert(
      known.some((p) => isDeepStrictEqual(p, pattern(group))),
      'New boarding RGB change',
    );
  }
}

// Preserve the original runs, including the location and RGB triples of
// every residual. Replay tolerances apply even when both variants recur.
function verifyFirst(first, reference, count) {
  assert.equal(first.length, count);
  for (const { trace, samples } of first) {
    assert.deepEqual(trace, reference.trace);
    assert.equal(samples.length, reference.samples.length);
    for (const [i, { changes, png, ...row }] of samples.entries()) {
      const { png: expected, ...matched } = reference.samples[i];
      assert.deepEqual(row, matched);
      assert.match(png, /^[a-f0-9]{64}$/);
      verifyOutside(changes);
      assert.equal(changes.length === 0, png === expected);
    }
  }
}

function verifyBoarding(runs, view, first) {
  if (first) assert.equal(first.length, methods.length);
  assert.equal(runs.length, methods.length);
  for (const [i, backend] of methods.entries()) {
    const [a, b] = runs[i];
    const count = a.trace.build.version === '1.39.0' ? 4 : 2;
    assert.equal(runs[i].length, count);
    if (first) verifyFirst(first[i], a, count);
    if (['1.38.0', '1.39.0'].includes(a.trace.build.version) || !isDeepStrictEqual(a, b)) {
      // Compare whole five-frame runs, never cherry-pick individual frames.
      // The older A-B-B-A run reverses the pair. New four-run sequences
      // must repeat in their original order.
      assert(first, backend + ' boarding replay requires ' + count + ' more runs');
      const pair = first[i].map(({ trace, samples }) => ({
        trace,
        samples: samples.map(({ changes, ...sample }) => {
          assert(Array.isArray(changes));
          return sample;
        }),
      }));
      if (count === 2 && isDeepStrictEqual(a, pair[1])) pair.reverse();
      assert.deepEqual(pair, runs[i], backend + ' boarding sequence was not reproduced');
      if (count === 4) compareBoardingPixels(first[i], i);
    }
    assert.deepEqual(a.trace.build, view.drives[0].build);
    const fixed = view.blocks.find((t) => t.key === 'old-city-' + backend.toLowerCase());
    const state = fixed.trace.state;
    assert.deepEqual({ ...a.trace.state, camera: state.camera }, state);
    assert.deepEqual(
      a.samples.map((r) => r.state),
      runs[0][0].samples.map((r) => r.state),
    );
    assert.deepEqual(
      a.samples.map((r) => r.state.tick),
      [410, 542, 610, 658, ['1.38.0', '1.39.0'].includes(a.trace.build.version) ? 846 : 730],
    );
    assert.deepEqual(
      a.samples.map((r) => r.state.phase),
      ['to_pickup', 'to_pickup', 'to_pickup', 'pickup_stop', 'to_dropoff'],
    );
    for (const r of a.samples) {
      const s = r.state;
      assert(r.backend.endsWith(backend));
      assert.equal(s.displayed, Math.round(s.speed));
      assert.equal(s.collisions, 0);
      assert(s.calls > 0 && s.calls <= 100);
      assert(s.phase === 'to_dropoff' ? r.person === 0 : r.person >= 150);
      assert.match(r.png, /^[a-f0-9]{64}$/);
    }
  }
}
function views(version, before, dir) {
  const out = join('docs', 'images', 'art', version);
  mkdirSync(out, { recursive: true });
  for (const b of methods) {
    for (const [suffix, crop] of [
      ['', '220:140:540:220'],
      ['-80', '176:112:432:176'],
    ]) {
      const key = 'S6-' + b.toLowerCase() + suffix;
      contactSheet(
        out,
        'crest-' + b.toLowerCase() + suffix + '.png',
        [before, dir].map((d) => join(d, 'drs-1', key + '.png')),
        2,
        440,
        280,
        'crop=' + crop + ',scale=440:280:flags=neighbor',
      );
    }
    contactSheet(
      out,
      'signal-' + b.toLowerCase() + '.jpg',
      [before, dir].map((d) => join(d, 'stripes', b + '-stripe-market-81.png')),
      2,
      364,
      464,
      'crop=182:232:785:4,scale=364:464:flags=lanczos',
    );
    for (const [id, keys] of [
      ['track', ['rail-54', 'cross-81', 'market-81', 'night-81']],
      ['junction', ['broad-81', 'skew-81', 'crater-81']],
    ]) {
      const paths = keys.flatMap((key) =>
        [before, dir].map((d) => join(d, 'stripes', b + '-stripe-' + key + '.png')),
      );
      contactSheet(
        out,
        id + '-' + b.toLowerCase() + '.jpg',
        paths,
        2,
        640,
        360,
        'scale=640:360:flags=lanczos',
      );
    }
  }
}

export {
  methods,
  signals,
  checkSignals,
  fixedViews,
  checkSight,
  collectBoarding,
  verifyFirst,
  verifyBoarding,
  views,
};
