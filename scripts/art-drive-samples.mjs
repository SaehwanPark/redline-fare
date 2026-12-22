// Validate the samples between the start and end of each production drive.
// Circuit peaks are zero-based. Endurance counts a frame after drawing it.
import assert from 'node:assert/strict';

function verifyPeak(first, frames, calls, through, peak, last) {
  assert(Number.isInteger(first) && first > 0 && first <= frames);
  assert(Number.isInteger(calls) && calls <= 100);
  assert(Number.isInteger(peak) && peak > 0 && peak >= last && peak <= calls);
  assert.equal(peak === calls, through >= first);
}

export function circuitSamples({ frames, peakAt, calls, samples }) {
  // production.ts sends 120 frames per batch and samples every tenth batch,
  // including the first. A short last batch may or may not be sampled.
  assert(Number.isInteger(frames) && frames > 0);
  assert.equal(samples.length, Math.ceil(frames / 1200));
  let last = 0;
  for (const [i, s] of samples.entries()) {
    assert.equal(s.drawn, Math.min(i * 1200 + 120, frames));
    assert(Number.isSafeInteger(s.heap) && s.heap > 0);
    assert(typeof s.hud === 'string' && s.hud.length > 0);
    verifyPeak(peakAt + 1, frames, calls, s.drawn, s.calls, last);
    last = s.calls;
  }
}

export function citySamples({ frames, firstPeakFrame, peakCalls, samples, checks, elapsed }) {
  // endurance.ts closes each 100-frame batch at settlement, restarting
  // from that frame. The next 1,000-frame threshold is still absolute.
  assert(Number.isSafeInteger(frames) && frames > 0 && Number.isFinite(elapsed));
  const expected = [];
  let drawn = 0,
    next = 1000;
  for (const { frame } of checks) {
    assert(Number.isInteger(frame) && frame > drawn && frame <= frames);
    while (drawn < frame) {
      drawn = Math.min(drawn + 100, frame);
      if (drawn >= next || drawn === frame) expected.push(drawn);
      if (drawn >= next) next += 1000;
    }
  }
  assert.equal(drawn, frames);
  assert.deepEqual(
    samples.map((s) => s.frame),
    expected,
  );
  let time = 0,
    last = 0;
  for (const s of samples) {
    assert(s.elapsed > time && s.elapsed <= elapsed);
    assert(Number.isSafeInteger(s.jsHeapBytes) && s.jsHeapBytes > 0);
    verifyPeak(firstPeakFrame, frames, peakCalls, s.frame, s.peakCalls, last);
    time = s.elapsed;
    last = s.peakCalls;
  }
}
