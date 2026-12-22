import assert from 'node:assert/strict';
import { crest } from './art-motion-frames.mjs';

const digest = /^[0-9a-f]{64}$/;

function hashes(list, frames) {
  assert.equal(list.length, frames);
  assert.equal(new Set(list).size, frames, 'Duplicate exposure');
  for (const value of list) assert.match(value, digest);
}
function mapCadence({ id, frames, maps }) {
  if (id !== 'old-city' && id !== 'merge') {
    assert.equal(maps, undefined);
    return;
  }
  assert.equal(maps.length, frames);
  let update = 0;
  for (const [i, m] of maps.entries()) {
    assert.deepEqual(m.box, maps[0].box);
    const [x, y, w, h] = m.box;
    assert(w > 100 && h > 100 && x >= 0 && y >= 0 && x + w < 1280 && y + h < 720);
    assert.match(m.digest, digest);
    if (i && m.digest !== maps[i - 1].digest) update = i;
    assert(i - update < 2, 'Stale minimap at ' + i);
  }
  assert.equal(new Set(maps.map((m) => m.digest)).size, frames / 2 + 1);
}

export function checkMedia(take, report) {
  const { frames, media, held, index } = take;
  hashes(take.hashes, frames);
  hashes(report.rgb, frames);
  const expected = [];
  for (let i = 0; i < frames; i++) {
    if (i % 60 === 0 || i === index || i === frames - 1)
      expected.push({ frame: i, sha: take.hashes[i] });
  }
  assert.deepEqual(held, expected, 'Different image on the held tick');
  mapCadence(take);
  for (const item of [report.master, report.video]) {
    assert.match(item.sha, digest);
    assert(item.size > 0);
  }
  const [video, audio] = media;
  assert.equal(media.length, 2);
  const packets = Math.ceil((frames * 800) / 1024) + 1;
  assert.deepEqual(
    [
      video.codec_name,
      video.width,
      video.height,
      video.avg_frame_rate,
      video.time_base,
      +video.start_time,
      video.duration_ts,
      +video.nb_frames,
    ],
    ['h264', 1280, 720, '60/1', '1/60000', 0, 1000 * frames, frames],
  );
  assert.deepEqual(
    [
      audio.codec_name,
      audio.channels,
      +audio.sample_rate,
      audio.time_base,
      +audio.start_time,
      audio.duration_ts,
      +audio.nb_frames,
    ],
    ['aac', 2, 48000, '1/48000', 0, 800 * frames, packets],
  );
  assert.equal(report.stamps.length, 3);
  for (const [i, p] of report.stamps.entries()) {
    assert.match(p.sha, digest);
    assert.deepEqual(
      [p.start, p.duration, p.count],
      i === 2 ? [-1024, 1024, packets] : [0, 1000, frames],
    );
  }
  assert.equal(report.ssim.length, frames);
  assert(report.ssim.every((x) => x >= 0.95 && x <= 1));
  const { motion } = report;
  assert.equal(motion.length, frames - 1);
  for (const [total, above, large, flip, highest, tile] of motion) {
    assert(total > 0 && total <= 320 * 180 * 255);
    assert(
      above <= 320 * 180 && above >= large && large >= flip && flip >= highest && highest >= 0,
    );
    assert(highest <= 64 && tile >= -1 && tile < 920);
    assert.equal(tile === -1, !highest);
  }
  const peak = (k) => crest(motion.map((row) => row[k]))[0] + 1;
  const hot = peak(4);
  return {
    hot,
    tile: motion[hot - 1][5],
    hits: motion[hot - 1][4],
    most: peak(3),
    step: peak(0),
    minSSIM: Math.min(...report.ssim),
  };
}
