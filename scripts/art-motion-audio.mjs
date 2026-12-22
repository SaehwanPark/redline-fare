import assert from 'node:assert/strict';

// Index 0 is the first sample in each 800-sample interval. The first
// two channels form the mix. The remaining six are diagnostic taps only.
export function audioCues(take, mix, original) {
  const { id, frames, audio, rows } = take;
  assert.deepEqual(audio.mix, {
    master: 0.65,
    drive: 0.78,
    traffic: 0.65,
    guidance: 0.88,
    radio: 0,
  });
  assert.match(audio.sha, /^[a-f0-9]{64}$/);
  assert.equal(audio.samples.length, frames);
  assert.equal(audio.lags.length, frames / 60);
  for (const [delay, correlation] of audio.lags) {
    assert.equal(delay, 288);
    assert(correlation > 0.99);
  }
  const impacts = [];
  for (const { frame, event } of audio.events) {
    const { tick, contacts } = rows[frame];
    assert(tick - event.tick >= 0 && tick - event.tick <= 2);
    if (event.type !== 'collision') continue;
    assert.equal(contacts, rows[frame - 1].contacts + 1);
    assert(event.impulseNs > 0);
    assert.equal(audio.samples[frame - 1][5][2], -1);
    const onset = audio.samples[frame][5][2];
    assert(onset >= 0 && onset + 288 < 800, 'Late or absent collision voice');
    impacts.push([frame, event.tick, tick, event.targetId, event.impulseNs, onset]);
  }
  if (id === 'rail') {
    assert.equal(impacts.length, 1);
    assert.deepEqual(impacts[0].slice(0, 4), [460, 1158, 1160, null]);
    assert.equal(impacts[0][4], 1832.4721354166666);
  } else if (original && id === 'old-city') {
    assert.equal(impacts.length, 1);
    assert.deepEqual(impacts[0].slice(0, 4), [577, 1167, 1168, 'tree_1303']);
  } else assert.deepEqual(impacts, []);
  assert.equal(rows.at(-1).contacts, impacts.length);
  const starts = [[], []];
  for (const [i, { tyre, levels }] of rows.entries()) {
    const sample = audio.samples[i];
    assert.equal(sample.length, 8);
    for (const [rms, peak, first] of sample) {
      assert(rms >= 0 && peak >= rms && Number.isFinite(peak));
      assert(Number.isInteger(first) && first >= -1 && first < 800);
      assert.equal(first === -1, peak <= 0.0001);
    }
    assert(sample[0][1] < 1 && sample[1][1] < 1);
    assert.equal(levels.length, 3);
    assert(levels.every((x) => x >= 0 && Number.isFinite(x)));
    assert.equal(tyre, levels[1] > 0 ? 'lock' : levels[0] > 0 ? 'scrub' : 'quiet');
    for (let c = 0; c < 2; c++) {
      if (!levels[c]) continue;
      const onset = sample[2 + c][2];
      assert(onset >= 0 && onset + 288 < 800, 'Missing tyre voice');
      if (i && rows[i - 1].levels[c] > 0) continue;
      // A decaying voice is already audible. Do not count it as a new
      // attack measured from silence.
      const silent = !i || audio.samples[i - 1][2 + c][2] < 0;
      starts[c].push([i, silent, onset]);
    }
  }
  const counts = {
    merge: [0, 0],
    'old-city': [0, 0],
    S2: [27, 0],
    S3: [0, 0],
    S4: [24, 20],
    S6: [7, 4],
    rail: [2, 2],
  };
  assert.deepEqual(
    starts.map((a) => a.length),
    counts[id],
  );
  assert.match(mix.sha, /^[a-f0-9]{64}$/);
  assert.equal(mix.padding, 0);
  assert(mix.peak < 1 && mix.peak > 0.01 && mix.db >= 30);
  assert.equal(mix.windows.length, frames);
  for (const [rms, correlation] of mix.windows) assert(rms > 0.001 && correlation > 0.98);
  assert.equal(mix.offsets.length, frames / 60);
  for (const { lag, corr } of mix.offsets) {
    assert.equal(lag, 0, 'AAC offset');
    assert(corr > 0.995);
  }
  return { impacts, starts };
}
