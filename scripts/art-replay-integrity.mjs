// The integration checks compare releases. Here we corrupt one observation
// at a time so a broken reader cannot appear to confirm those comparisons.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import { decodeGhost, encodeGhost } from '../src/shared/circuit/ghost.ts';
import { sha } from './art-camera-views.mjs';
import { replayFirst } from './art-curb-rides.mjs';
import { lapReference } from './art-lap-reference.mjs';
import { circuitSamples, citySamples } from './art-drive-samples.mjs';
import { verifyOutside } from './art-pixel-changes.mjs';
import { verifyBoarding } from './art-street-views.mjs';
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

test('both four-run boarding series preserve order and the historical RGB pairs', () => {
  const { boarding, firstBoarding, run } = packed('docs/metrics/1.39.0-streets.json.gz');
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
