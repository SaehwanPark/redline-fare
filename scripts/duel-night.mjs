import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { evidence } from './competition-evidence.mjs';
import { checkResponses } from './art-curb-rides.mjs';
import { count, edits, sourceFrames } from './duel-cut.mjs';

function north(r) {
  const { config: c, outcome: o, points, short, info, pass, beside, first, last } = r;
  assert.deepEqual(c.cars, ['evo', 'idr']);
  assert.deepEqual(c.route, { name: 'S1', from: 0, to: 6944.633 });
  assert.deepEqual([c.tick, c.clock, c.guide, c.hood], [0, 'late_night', 'true', false]);
  assert.deepEqual(c.screen, [1920, 1080]);
  assert.deepEqual(
    [c.judge.rule, c.judge.leader, c.judge.level, c.judge.opponent.kind, c.judge.opponent.model],
    ['classic', 1, 'Pro', 'open', 'idr'],
  );
  assert.deepEqual([o.decision, o.round, o.winner], ['pass', 1, 0]);
  assert.deepEqual(o.collisions, [0, 0]);
  assert.deepEqual(o.faults, [null, null]);
  assert(
    o.start[1] < o.start[0] &&
      o.start[0] < short[beside][0] &&
      beside < pass &&
      pass < first &&
      first < last,
  );
  assert.equal(short.length, r.count);
  assert.equal(r.count, last + 151);
  assert.equal(
    short.findIndex((v) => v[0] >= o.finish[0]),
    first,
  );
  assert.equal(
    short.findIndex((v) => v[0] >= o.finish[1]),
    last,
  );
  assert(Math.abs(short[beside][4] - short[beside][5]) <= 2);
  assert(short[pass][4] - short[pass][5] > 100 * (c.sides[0] + c.sides[1]));
  for (const [i, [tick, calls, voices, speed, , , valid]] of short.entries()) {
    assert.equal(tick, Math.min(6 + i * 2, Math.ceil(o.finish[1])));
    assert.equal(valid, Number(i >= pass));
    if (i < last) assert(calls > 0 && calls <= 100 && speed > 0 && voices === 15);
  }
  assert.equal(Math.max(...short.slice(0, last + 1).map((v) => v[1])), r.calls);
  const at = (i) => points.find((p) => p.frame === i);
  assert(points.every((p) => p.clock === c.clock && !p.evFiring));
  assert(points.some((p) => p.hint.includes('km/h')));
  assert(at(0).text.includes('롤링 출발'));
  assert(at(pass + 5).text.includes('유효 추월'));
  assert(at(first + 4).text.includes('상대 대기 중'));
  assert(points.filter((p) => p.frame < last).every((p) => !p.verdict));
  assert.deepEqual(at(last - 1).finish, [o.finish[0], -1]);
  assert.deepEqual(at(last).finish, o.finish);
  const lead = (o.finish[1] - o.finish[0]) / 120;
  assert.equal(at(r.count - 1).verdict, '유효 추월 · 선착 · ' + lead.toFixed(3) + ' s');
  assert.equal(info.frame, r.count - 1);
  assert.equal(info.contexts, 1);
  assert.equal(info.loops + info.tones + info.triggers, 15);
  assert(info.starts.every((i) => i === 0));
  assert.equal(r.requests.length, 4);
  assert.deepEqual(
    info.shifts,
    info.events.map((e) => e.frame),
  );
  for (const { frame, tick } of info.events) assert([2 * frame + 4, 2 * frame + 5].includes(tick));
  assert.equal(r.stats.length, 2);
  for (const s of r.stats) assert(s.peak > 0.02 && s.peak < 1 && s.levels.length === r.count);
  console.log(
    'S1',
    r.count,
    'frames, pass',
    pass,
    'finish',
    first,
    last,
    lead,
    'seconds,',
    r.calls,
    'calls,',
    info.shifts.length,
    'shifts',
  );
}
function gp({ change: s, toggles, end }) {
  const { initial: a, before: b, incoming: c } = s;
  assert.deepEqual([a.rule, a.route, a.level, a.leader, a.round], ['breakaway', 1, 'Pro', 1, 1]);
  assert.deepEqual(a.cars, [
    ['idr', 'Sport'],
    ['idr', 'Sport'],
  ]);
  assert.deepEqual(a.cars, b.cars);
  assert.deepEqual(c.cars, a.cars);
  const gap = b.finish[0] - b.finish[1];
  assert(gap > 0 && gap < 360 && b.decision === 'swap');
  assert(c.leader === 0 && c.round === 2 && c.tick <= 1 && c.decision === 'running');
  assert(s.calls > 0 && s.calls <= 100);
  assert.deepEqual(
    toggles.map((t) => t.enabled),
    [false, true],
  );
  for (const t of toggles)
    assert(
      t.pressed === String(t.enabled) && t.round === 2 && t.backend.webgl2 > 0 && !t.backend.webgpu,
    );
  let time = 0;
  for (const p of [s.start, s.outgoing, s.next, end]) {
    assert(
      p.url === 'last-apex.ogg' &&
        p.streams === 1 &&
        p.voices === 16 &&
        p.rms > 0 &&
        !p.paused &&
        p.time > time,
    );
    assert.deepEqual(p.events, s.start.events);
    time = p.time;
  }
  console.log('GP S2', gap / 120, 's, round 2, player time', s.outgoing.time, s.next.time);
}
function race(r) {
  const { start, running, levels: l, home: h, before } = r;
  assert.equal(start.size, 2);
  assert(
    start.countdown > 0 &&
      !running.countdown &&
      running.ticks > 0 &&
      !running.contacts &&
      running.speed > 0,
  );
  assert(!running.backend.webgl2 && running.backend.webgpu > 0 && running.backend.webgpu <= 100);
  assert.equal(r.result.length, 2);
  assert(r.result[1].includes('미완주'));
  for (const x of [l.start, l.on, l.resumed])
    assert(!x.paused && x.rms > 0 && x.voices === 16 && x.streams === 1);
  for (const x of [l.off, l.paused, l.zero]) assert(x.paused && x.rms < 1e-5);
  assert(
    l.zero.voices === 15 &&
      !l.zero.gain &&
      l.zero.time === l.paused.time &&
      l.resumed.time > l.zero.time,
  );
  assert(Math.abs(l.resumed.gain - 0.6) < 0.01 && h.choice === '60' && h.closed);
  assert(h.city.url === 'after-hours.ogg' && Math.abs(h.city.gain - 0.37) < 0.01 && h.city.rms > 0);
  assert.deepEqual(before, r.after);
  const old = JSON.parse(
    gunzipSync(readFileSync('docs/data/competition/release/solo.json.gz')),
  ).results.roads.find(
    (t) => t.key === before.key && t.device === 'keyboard' && t.backend === 'webgpu',
  );
  assert.deepEqual(
    [before.source, before.lap, before.ghost, before.bytes],
    [old.candidate.zip, old.lapSha256, old.ghostSha256, old.ghostBytes],
  );
  assert(before.setup.mode === 'Comfort' && before.setup.guidePace === 'safe');
  console.log('2 cars', running.ticks, 'ticks, ghost', before.bytes, 'bytes, radio', h.city.gain);
}
function playback(report, n) {
  assert.deepEqual(report.edits, edits);
  assert.equal(report.count, count);
  const source = sourceFrames();
  assert(source.every((v, i) => !i || v > source[i - 1]));
  assert.equal(count, 45 * 60);
  assert.equal(source.at(-1), n.count - 1);
  const { Full, Share, Mobile } = report.media;
  assert.equal(Share.audio.pcmHash, Mobile.audio.pcmHash);
  assert(Mobile.bytes < 20 * 1024 ** 2 && Mobile.bytes < Share.bytes && Share.bytes < Full.bytes);
  for (const [id, m] of Object.entries(report.media)) {
    const full = id === 'Full',
      phone = id === 'Mobile';
    const { video, audio, details: d, screen: s } = m;
    const frames = full ? n.count : phone ? count / 2 : count;
    const rate = phone ? 30 : 60,
      samples = (48000 * frames) / rate;
    assert.equal(m.frames, frames);
    assert.equal(m.rate, rate);
    assert.match(m.hash, /^[a-f0-9]{64}$/);
    assert.deepEqual(
      [d.v.width, d.v.height, d.v.pix_fmt, d.v.codec_name, d.v.avg_frame_rate],
      [phone ? 1280 : 1920, phone ? 720 : 1080, 'yuv420p', 'h264', rate + '/1'],
    );
    assert.deepEqual([d.a.codec_name, d.a.channels, +d.a.sample_rate], ['aac', 2, 48000]);
    assert(Math.abs(d.a.duration_ts - samples) <= 24);
    assert.equal(d.video.count, frames);
    assert.equal(d.video.first, 0);
    assert.equal(d.video.last, (frames - 1) * d.video.step);
    assert.equal(d.audio.count, Math.ceil(samples / 1024) + 1);
    assert(Math.abs(audio.decoded - samples) <= 1024 && audio.correlation > 0.97 && audio.peak < 1);
    assert(audio.rms.slice(1, -28).every((x) => x > 100));
    assert.equal(video.errors.length, full ? 0 : frames);
    assert(video.errors.every((y) => y < 5000));
    assert(s.ended && !s.error && s.width === d.v.width && s.height === d.v.height);
    assert(Math.abs(s.duration - frames / rate) < 0.002);
    const marks = [0, n.beside, n.pass, n.first, n.last];
    assert.equal(s.positions.length, marks.length);
    for (const [i, [target, first, last]] of s.positions.entries()) {
      assert.equal(target, (full ? marks[i] : source.indexOf(marks[i])) / 60);
      assert(target >= 0 && Math.abs(first - target) < 0.2 && last > first);
    }
    console.log(
      id,
      frames / rate,
      's,',
      m.bytes,
      'bytes,',
      audio.correlation.toFixed(6),
      'audio correlation, repeat frames',
      video.repeats,
    );
  }
}

evidence('duel-night', ({ night, swap, race: two, media }) => {
  const site = media.site;
  assert.equal(site.version, '1.52.1');
  assert.equal(site.zip, 'af11091f63dbebc1d666facd228898d4800b26fd25e86fe2d0228f0b0532b142');
  assert.equal(
    site.static,
    Object.values(site.files).reduce((sum, v) => sum + v.bytes, 0),
  );
  assert(site.bytes <= 50000000 && site.static < 20000000);
  for (const r of [night, swap, two]) {
    assert.deepEqual(r.errors, []);
    assert.equal(r.browser, night.browser);
    assert.equal(r.receipt.zip, site.zip);
    assert.equal(r.receipt.version, site.version);
    assert.equal(r.receipt.revision, site.revision);
    checkResponses(site.files, r.receipt);
    for (const name of ['shift', 'tyre', 'kerb', 'wake']) {
      const key = 'circuit-' + name + '.ogg';
      assert.equal(r.requests.filter((k) => k === key).length, 1);
      assert(r.receipt.files['audio/' + key]);
    }
    assert.equal(!!r.receipt.files['audio/last-apex.ogg'], r !== night);
    assert.equal(!!r.receipt.files['audio/after-hours.ogg'], r === two);
  }
  north(night);
  gp(swap);
  race(two);
  playback(media, night);
});
