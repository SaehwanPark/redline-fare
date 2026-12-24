import assert from 'node:assert/strict';
import { evidence } from './competition-evidence.mjs';

const score = 'last-apex.ogg';
function playing(sample, volume, track = score) {
  assert(!sample.error && !sample.paused && sample.loop && sample.status === 'running');
  assert(sample.rms > 0.0001 && sample.time > 0);
  assert.equal(sample.url, track);
  assert.equal(sample.voices, 16);
  if (volume !== undefined) assert(Math.abs(sample.gain - volume) < 0.01);
}
function quiet(sample, voices) {
  assert(sample.paused && sample.rms < 0.00001);
  assert.equal(sample.voices, voices);
}

evidence('duel-music', (data) => {
  assert.equal(Object.keys(data).length, 9);
  const review = data.review;
  for (const renderer of ['webgpu', 'webgl2']) {
    const record = (mode) => {
      const r = data[renderer + '-' + mode];
      assert.equal(r.mode, mode);
      assert.equal(r.renderer, renderer);
      assert.equal(r.browser, review.browser);
      assert.deepEqual(r.errors, []);
      const names = r.requests.map((u) => u.split('/').at(-1));
      for (const key of ['kerb', 'shift', 'tyre', 'wake'])
        assert.equal(names.filter((n) => n === 'circuit-' + key + '.ogg').length, 1);
      assert(names.includes(score));
      assert.equal(names.includes('after-hours.ogg'), mode === 'normal');
      if (mode === 'failure') assert.equal(names.filter((n) => n === score).length, 1);
      return r.details;
    };
    const { swap: s, levels: l, home: h } = record('normal');
    const { initial: a, before: b, incoming: c } = s;
    assert.deepEqual([a.round, a.leader, a.level, a.rule, a.route], [1, 1, 'Pro', 'classic', 2]);
    assert.deepEqual(a.cars, [
      ['ff_compact', 'Sport'],
      ['ff_compact', 'Sport'],
    ]);
    assert.deepEqual(a.cars, b.cars);
    assert.deepEqual(b.cars, c.cars);
    assert(b.finish[0] > b.finish[1] && b.finish[1] > 0 && b.decision === 'swap');
    assert(c.round === 2 && c.leader === 0 && c.tick <= 1 && c.decision === 'running');
    assert(s.calls > 0 && s.calls <= 100);
    for (const sample of [s.start, s.outgoing, s.next]) {
      playing(sample);
      assert.equal(sample.streams, 1);
      assert.deepEqual(sample.events, s.start.events);
    }
    assert(s.start.time < s.outgoing.time && s.outgoing.time < s.next.time);
    playing(l.start);
    quiet(l.off, 0);
    playing(l.on);
    quiet(l.paused, 0);
    quiet(l.zero, 15);
    assert(l.on.time > l.off.time && l.zero.time === l.paused.time);
    playing(l.resumed, 0.6);
    assert(l.resumed.time > l.zero.time);
    assert(h.choice === '60' && h.closed);
    playing(h.city, 0.37, 'after-hours.ogg');
    playing(record('muted').unmuted, 0.37);
    const zero = record('zero');
    quiet(zero.off, 15);
    assert.equal(zero.off.url, '');
    playing(zero.enabled, 0.45);
    const { speed, missing } = record('failure');
    quiet(missing, 15);
    assert(missing.error && speed > 1);
    console.log(
      renderer,
      'swap',
      s.outgoing.time,
      s.next.time,
      'pause',
      l.paused.time,
      l.resumed.time,
      'city',
      h.city.gain,
      'failed stream (km/h)',
      (3.6 * speed).toFixed(1),
    );
  }
  assert.deepEqual(review.errors, []);
  const { frames, samples, start, during, end, restart, loop } = review;
  assert(frames > 250 && samples.length === 680);
  for (const sample of [start, during, end, restart]) playing(sample);
  assert(during.time > 33 && end.time > 95.7 && restart.time < 2);
  assert(loop.contacts === 0 && loop.tick === 11524);
  const edge = loop.edge;
  assert(edge.length > 20 && edge.some(([t]) => t < 0.5) && edge.some(([t]) => t > 95.5));
  assert(samples.every((s) => s.voices === 16 && s.radio <= 0.451));
  assert(samples.some((s) => s.cue !== 'quiet'));
  const minimum = Math.min(...samples.map((s) => s.radio));
  const reduced = samples.findIndex((s) => s.cue !== 'quiet' && s.radio < 0.2);
  assert(
    reduced > 0 && samples.slice(reduced + 1).some((s) => s.cue === 'quiet' && s.radio > 0.42),
  );
  assert(Math.abs(during.gain - 0.45) < 0.01);
  assert(edge.every(([, level]) => level > 0.0001));
  assert(Math.max(...samples.map((s) => s.gear)) >= 4);
  console.log(
    'GP race',
    frames,
    loop.tick,
    minimum,
    end.time,
    restart.time,
    'edge',
    edge.length,
    'lowest rms',
    Math.min(...edge.map((row) => row[1])),
  );
});
