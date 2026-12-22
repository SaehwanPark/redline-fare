import assert from 'node:assert/strict';

type Probe =
  | 'road'
  | 'busy'
  | 'left'
  | 'right'
  | 'scrub'
  | 'skid'
  | 'zero'
  | 'latch'
  | 'fare'
  | 'peak'
  | 'muted'
  | 'unmuted'
  | 'paused'
  | 'back'
  | 'music'
  | 'passingLeft'
  | 'passingRight';
type Reading = ReturnType<Window['measureStreetAudio']['read']>;

// The live runner also checks the network before enabling the radio.
// Replay the signal, pause, panning and node budgets on saved samples.
export function checkAudio(radio: readonly string[], readings: Record<Probe, Reading>) {
  const {
    road,
    busy,
    left,
    right,
    scrub,
    skid,
    zero,
    latch,
    fare,
    muted,
    unmuted,
    paused,
    back,
    music,
    passingLeft,
    passingRight,
  } = readings;
  assert.equal(Object.keys(readings).length, 17);
  assert(readings.peak);
  assert(radio.length > 0);
  assert(music.left.rms > 0.005 && music.right.rms > 0.005 && !music.paused);
  assert(passingLeft.left.rms > passingLeft.right.rms * 4 && passingLeft.left.rms > 0.01);
  assert(passingRight.right.rms > passingRight.left.rms * 4 && passingRight.right.rms > 0.01);
  assert(road.left.rms > 0.01 && road.paused && !busy.paused);
  assert(left.left.rms > left.right.rms * 1.25, 'left cue masked');
  assert(right.right.rms > right.left.rms * 1.25, 'right cue masked');
  assert(scrub.tire.rms > road.tire.rms * 1.35, 'scrub band masked');
  assert(skid.tire.rms > scrub.tire.rms * 1.4, 'skid band masked');
  assert(zero.left.peak < 0.0001 && latch.left.peak > 0.04 && fare.right.peak > 0.04);
  for (const r of [paused, muted])
    assert(r.left.peak < 0.0001 && r.right.peak < 0.0001 && r.paused);
  assert(
    unmuted.playhead > muted.playhead && back.playhead > paused.playhead && back.left.rms > 0.01,
  );
  for (const entry of Object.values(readings)) {
    assert.deepEqual(entry.nodes, { loop: 11, oscillator: 4, media: 1, spatial: 3 });
    assert(entry.left.peak < 1 && entry.right.peak < 1 && entry.voices <= 16);
  }
}
