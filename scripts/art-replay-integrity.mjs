// The integration checks compare releases. Here we corrupt one observation
// at a time so a broken reader cannot appear to confirm those comparisons.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import { decodeGhost, encodeGhost } from '../src/shared/circuit/ghost.ts';
import { sha } from './art-camera-views.mjs';
import { replayFirst } from './art-curb-rides.mjs';
import { checkTrimFrame } from './art-curb-trim.mjs';
import { lapReference } from './art-lap-reference.mjs';
import { circuitSamples, citySamples } from './art-drive-samples.mjs';
import { verifyOutside } from './art-pixel-changes.mjs';
import { verifyBoarding } from './art-street-views.mjs';
import { relativeTimes, verifyPairs, verifySeries } from './art-boarding-repeats.mjs';
import { fromReference } from './art-boarding-atlas.mjs';
import { verifyPaving } from './art-boarding-repaint.mjs';
import { verifyPool } from './art-boarding-isolation.mjs';
import { verifyOrder } from './art-boarding-maps.mjs';
import { verifySwaps } from './art-boarding-swaps.mjs';
import { packed } from './art-water-strikes.mjs';

test('a display offset cannot conceal speed, wheel, tick or boarding changes', () => {
  const frames = [
    { tick: 46, speed: 0, spin: [0, 0, 0, 0], visible: true, hud: 0 },
    { tick: 48, speed: 0.6, spin: [1, 1, 1, 1], visible: true, hud: 1 },
  ];
  const original = [frames[0], { ...frames[1], hud: 0 }];
  const first = { digest: sha(JSON.stringify(original)), hud: [[1, 0]] };
  assert.deepEqual(replayFirst(first, frames), original);
  assert.equal(frames[1].hud, 1);
  for (const edit of [{ tick: 42 }, { speed: 0.61 }, { spin: [1, 2, 1, 1] }, { visible: false }]) {
    const changed = [frames[0], { ...frames[1], ...edit }];
    assert.throws(() => replayFirst(first, changed), assert.AssertionError);
  }
  for (const hud of [
    [],
    [[1, 2]],
    [
      [1, 0],
      [1, 0],
    ],
  ])
    assert.throws(() => replayFirst({ ...first, hud }, frames), assert.AssertionError);
});

test('a missing draw requires shop boxes outside the view and identical forced pixels', () => {
  const source = { tick: 46, x: 15, z: 30, calls: 77 };
  const draw = { calls: 77, triangles: 675452, hash: 'a'.repeat(64) };
  const visible = { ...draw, calls: 78, triangles: 680912 };
  const frame = {
    tick: 46,
    x: 15,
    z: 30,
    count: 546,
    clip: [430, -210, 120, 44, 58],
    draws: [draw, visible, draw],
  };
  const check = (edit) => checkTrimFrame({ ...frame, ...edit }, source, 0, true, true);
  assert.equal(check({}), false);
  for (const change of [
    { clip: [430, 0, 120, 44, 58] },
    { count: 545 },
    { x: 14.9 },
    { draws: [draw, draw, draw] },
    { draws: [draw, { ...visible, triangles: 680911 }, draw] },
    { draws: [draw, { ...visible, hash: 'b'.repeat(64) }, draw] },
    { draws: [draw, visible, { ...draw, hash: 'b'.repeat(64) }] },
  ])
    assert.throws(() => check(change), assert.AssertionError);
});

test('one-step paving drift needs the same floor, clear street and measured palette', () => {
  const a = [18, 25, 36];
  const b = [18, 25, 37];
  const coordinate = 332 * 1280 + 1154;
  const row = (c) => [coordinate, c, c, b, c, c, c, [9, 20, 43]];
  const initial = row(a);
  const colours = [a, b];
  verifyPaving(initial, row(b), colours);
  assert.throws(() => verifyPaving(initial, row(b)));
  assert.throws(() => verifyPaving(initial, row([18, 25, 38]), colours));
  for (const index of [2, 3, 6, 7]) {
    const altered = row(b);
    altered[index] = a;
    assert.throws(() => verifyPaving(initial, altered, colours));
  }
  const flat = [row(a), row(b)];
  for (const sample of flat) sample[7] = b;
  assert.throws(() => verifyPaving(...flat, colours));
});

test('a five-frame boarding sequence needs an independent whole replay', () => {
  const { boarding, firstBoarding, run } = packed('docs/metrics/1.38.0-streets.json.gz');
  verifyBoarding(boarding, run, firstBoarding);
  const verify = (b, first) => verifyBoarding(b, run, first);
  assert.throws(() => verify(boarding), assert.AssertionError);
  const mixed = globalThis.structuredClone(boarding);
  const row = mixed[1][0].samples[1];
  row.png = row.png === '0'.repeat(64) ? '1'.repeat(64) : '0'.repeat(64);
  assert.throws(() => verify(mixed, firstBoarding), assert.AssertionError);
  const lost = globalThis.structuredClone(firstBoarding);
  lost[0][0].samples[0].person = 0;
  assert.throws(() => verify(boarding, lost), assert.AssertionError);
});

test('overlapping queues keep the same timeline when the longest starts first', () => {
  assert.deepEqual(
    relativeTimes([
      [2020, 2050],
      [2000, 2030],
      [2040, 2060],
    ]),
    [
      [20, 50],
      [0, 30],
      [40, 60],
    ],
  );
});

test('both four-run boarding series preserve order and the historical RGB pairs', () => {
  const { boarding, firstBoarding, run } = packed(
    'docs/metrics/1.39.0-motion/withdrawn-boarding.json.gz',
  );
  assert.equal(
    run.drives[0].build.zip,
    '5f0326d6620c32aefb7c43467ce566b41730f735bcb9ee2d6f61d93346b998f8',
  );
  verifyBoarding(boarding, run, firstBoarding);
  const wrongOrder = globalThis.structuredClone(boarding);
  wrongOrder[1].reverse();
  assert.throws(() => verifyBoarding(wrongOrder, run, firstBoarding), assert.AssertionError);
  const short = boarding.map((sequence) => sequence.slice(0, 2));
  assert.throws(() => verifyBoarding(short, run, firstBoarding), assert.AssertionError);

  const changed = globalThis.structuredClone(firstBoarding);
  const pixel = changed[1].flatMap((s) => s.samples.flatMap((f) => f.changes))[0];
  pixel[0]++;
  assert.throws(() => verifyBoarding(boarding, run, changed), /New boarding RGB change/);
});

test('two valid comparisons against a reference may fail against each other', () => {
  const group = (red) => ({
    pattern: [[[9, 80, 2, 3, red, 2, 3]]],
    row: { samples: [{ png: String(red) }] },
  });
  const a = group(79),
    b = group(81);
  for (const item of [a, b]) verifyOutside(item.pattern[0]);
  assert.throws(() => verifyPairs([a, b]), assert.AssertionError);
});

test('a different first backdrop preserves every absolute RGB pair in both directions', () => {
  const a = [
    [81, 3, 10, 7, 4, 10, 7],
    [93, 77, 28, 9, 77, 29, 9],
  ];
  const b = [
    [81, 4, 10, 7, 3, 10, 7],
    [99, 3, 4, 7, 3, 4, 8],
  ];
  assert.deepEqual(fromReference([b], [a]), [[a[1], b[1]]]);
  assert.deepEqual(fromReference([[]], [a]), [a]);
  assert.deepEqual(fromReference([b], null), [b]);
  b[0][2]++;
  assert.throws(() => fromReference([b], [a]), assert.AssertionError);
});

test('natural pairs and two ordered eight-run controls cannot replace each other', () => {
  const data = packed('docs/metrics/1.39.0-streets.json.gz');
  const { series: s, firstBoarding } = data;
  const plain = (runs) =>
    runs.map((api) =>
      api.map(({ trace, samples }) => ({
        trace,
        samples: samples.map(({ changes, ...frame }) => {
          assert(Array.isArray(changes));
          return frame;
        }),
      })),
    );
  const target = plain(firstBoarding.map((api, i) => [...api, ...s.second[i]]));
  const native = plain(s.all);
  const check = (sequence, observations = native) =>
    verifyOrder(sequence, s.maps, target, observations);
  check(s.ordered);
  assert.throws(() => check([s.ordered[0]]), assert.AssertionError);
  assert.throws(() => check(s.ordered.toReversed()), assert.AssertionError);
  assert.throws(() => check(s.ordered, [native[0], native[0]]), assert.AssertionError);
  const sample = s.ordered.at(-1)[7][1];
  const last = sample.samples[4];
  const png = last.png;
  last.png = sample.samples[3].png;
  assert.throws(() => check(s.ordered), assert.AssertionError);
  last.png = png;
  s.pairs[0].reversed = !s.pairs[0].reversed;
  assert.throws(() => verifySeries(data), assert.AssertionError);
});

test('the previous pavement discrepancy cannot excuse a live swap or a changed lamp', () => {
  const { series: s } = packed('docs/metrics/1.39.0-streets.json.gz');
  const check = () => verifySwaps(s.swaps, s.maps, s.isolation);
  check();
  const live = s.swaps[1][0][1].views[0];
  live[4] = s.swaps[1][0][0].views[0][4];
  assert.throws(check, assert.AssertionError);
  const position = 278 * 1280 + 562;
  const [a, b] = s.district[3].map((v) => v.pixels.find(([p]) => p === position));
  const isolated = s.isolation[0][1];
  const match = () => verifyPool(a, b, isolated, [b[1], b[7]]);
  match();
  isolated[1].layers[11][11][1][0]++;
  assert.throws(match, assert.AssertionError);
});

test('all boarding runs are retained, including the failed second block and unused runs', () => {
  const data = packed('docs/metrics/1.39.0-motion/withdrawn-boarding.json.gz');
  verifySeries(data);
  const { series, firstBoarding, run } = data;
  const original = series.second.map((api) =>
    api.map(({ trace, samples }) => ({
      trace,
      samples: samples.map(({ changes, ...s }) => {
        assert(Array.isArray(changes));
        return s;
      }),
    })),
  );
  assert.throws(() => verifyBoarding(original, run, firstBoarding), /sequence was not reproduced/);
  const i = series.all[0].findIndex((_, k) => series.starts.every((x) => k < x || k >= x + 4));
  assert(i >= 0);
  const f = series.all[1][i].samples[4];
  const saved = f.png;
  f.png = '0'.repeat(64);
  assert.throws(() => verifySeries(data), assert.AssertionError);
  f.png = saved;
  const second = series.starts[1];
  series.starts[1] = series.starts[0];
  assert.throws(() => verifySeries(data), assert.AssertionError);
  series.starts[1] = second;
  const timestamp = series.times[second];
  series.times[second] = [0, 0];
  assert.throws(() => verifySeries(data), assert.AssertionError);
  series.times[second] = timestamp;
  const texture = series.maps[1][1][0];
  const originalMap = texture.atlas;
  texture.atlas = series.maps[1][1].find((s) => s.samples[0].png !== texture.samples[0].png).atlas;
  assert.throws(() => verifySeries(data), assert.AssertionError);
  texture.atlas = originalMap;
  const frame = series.district.flat(1).find((probe) => probe.pixels.length);
  const composite = frame.pixels[0][6];
  frame.pixels[0][6] = composite.map((n) => (n + 128) % 256);
  assert.throws(() => verifySeries(data), assert.AssertionError);
  frame.pixels[0][6] = composite;
  series.all[1].pop();
  assert.throws(() => verifySeries(data), assert.AssertionError);
});

test('an allowed background deviation stays outside the measured material', () => {
  const rows = Array.from({ length: 129 }, (_, n) => [n, 4, 5, 6, 4, 5, 7]);
  verifyOutside(rows.slice(0, 128));
  assert.throws(() => verifyOutside(rows), assert.AssertionError);
  assert.throws(() => verifyOutside([rows[0]], ([p]) => p === 0), assert.AssertionError);
  assert.throws(() => verifyOutside([[0, 4, 5, 6, 4, 5, 8]]), assert.AssertionError);
});

test('samples cover the scheduled batches and locate the first peak on the correct frame', () => {
  const run = packed('docs/metrics/1.38.0-circuit-checks.json.gz').inputs[0].records.gpu;
  circuitSamples(run);
  assert.throws(
    () => circuitSamples({ ...run, samples: run.samples.slice(1) }),
    assert.AssertionError,
  );
  const before = run.samples.find((s) => s.calls < run.calls);
  const after = run.samples.find((s) => s.calls === run.calls);
  assert(before && after);
  for (const peakAt of [before.drawn - 1, after.drawn])
    assert.throws(() => circuitSamples({ ...run, peakAt }), assert.AssertionError);

  // The first settlement moves the next batch past the 1,000-frame boundary.
  const city = {
    frames: 1307,
    firstPeakFrame: 1007,
    peakCalls: 96,
    elapsed: 65.4,
    checks: [{ frame: 907 }, { frame: 1307 }],
    samples: [
      { frame: 907, elapsed: 45.4, jsHeapBytes: 100, peakCalls: 90 },
      { frame: 1007, elapsed: 50.4, jsHeapBytes: 110, peakCalls: 96 },
      { frame: 1307, elapsed: 65.4, jsHeapBytes: 105, peakCalls: 96 },
    ],
  };
  citySamples(city);
  assert.throws(() => citySamples({ ...city, firstPeakFrame: 1008 }), assert.AssertionError);
  for (const change of [{ frame: 1000 }, { peakCalls: 89 }, { elapsed: 66 }, { jsHeapBytes: 0 }]) {
    const bad = globalThis.structuredClone(city);
    Object.assign(bad.samples[1], change);
    assert.throws(() => citySamples(bad), assert.AssertionError);
  }
});

test('all ten reconstructed ghosts round-trip and reject same-length corruption', () => {
  const original = packed('docs/metrics/1.38.0-lap-reference.json.gz');
  const references = lapReference(original);
  for (const [name, { lap, ghost }] of Object.entries(original)) {
    const bytes = Uint8Array.from(Buffer.from(ghost, 'base64'));
    assert.equal(sha(bytes), references.get(name).ghostSha256);
    const decoded = decodeGhost(bytes, lap.time);
    assert(decoded);
    assert.deepEqual(encodeGhost(decoded), bytes);
    bytes[bytes.length - 1] ^= 1;
    assert.equal(decodeGhost(bytes, lap.time), null);
  }
});
