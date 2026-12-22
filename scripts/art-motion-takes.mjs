import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { sha, file } from './art-camera-views.mjs';
import { packed } from './art-water-strikes.mjs';
import { audioCues } from './art-motion-audio.mjs';
import { checkMedia } from './art-motion-media.mjs';
import { checkExposure, inspectFrames, motionHash, crest } from './art-motion-frames.mjs';

function videoFiles(root, version, api, id, take, report) {
  const dir = join(root, 'final', version, api, id);
  const mp4 = join(dir, 'drive.mp4');
  assert.equal(file(mp4), report.video.sha);
  assert.equal(statSync(mp4).size, report.video.size);
  const sound = readFileSync(join(dir, 'audio.f32'));
  assert.equal(sound.length, 800 * 8 * take.frames);
  assert.equal(sha(sound), take.audio.sha);
  for (let i = 0; i < take.frames; i++) {
    if (i % 120 === 0 || i === take.index || i === take.frames - 1)
      assert.equal(file(dir, i + '.png'), take.hashes[i]);
  }
}

function exposure(dest, root, role, ref, api, id) {
  const { version } = ref.manifest;
  const dir = join(dest, version, api);
  function archive(name) {
    const out = join(dir, id + '-' + name + '.json.gz');
    if (root) {
      mkdirSync(dir, { recursive: true });
      copyFileSync(join(root, 'final', version, api, id, name + '.json.gz'), out);
    }
    return out;
  }
  const scan = archive('scan'),
    reportPath = archive('report');
  const take = packed(scan),
    report = packed(reportPath);
  assert.equal(file(scan), report.scan);
  if (root) videoFiles(root, version, api, id, take, report);
  checkExposure(take, id, api, ref);
  const media = checkMedia(take, report);
  const audio = audioCues(take, report.mix, role === 'base');
  let physics;
  if (role === 'prior' && id === 'S6') {
    assert.throws(() => inspectFrames(take, false), /Road shadow step/);
    const offsets = take.rows.map((r) => r.shadow[1] - r.position[1]);
    const rise = crest(offsets.map((x, i) => (i ? Math.abs(x - offsets[i - 1]) * 1000 : 0)));
    assert.equal(rise[0], 565);
    assert(rise[1] > 51 && rise[1] < 52);
    physics = { rise };
  } else physics = inspectFrames(take, role === 'base');
  const metrics = {
    scan: report.scan,
    report: file(reportPath),
    ...media,
    ...audio,
    ...physics,
    motion: motionHash(take.rows),
    trajectory: take.trajectory,
    video: report.video,
    master: report.master,
  };
  return { take, metrics };
}

export function recordings({ dest, root, refs, api, id }) {
  const shots = {},
    summary = {};
  const bytes = gunzipSync(readFileSync(join(dest, 'inputs', id + '.f64.gz')));
  const input = sha(bytes);
  for (const [role, ref] of Object.entries(refs)) {
    const { take, metrics } = exposure(dest, root, role, ref, api, id);
    assert.equal(take.input, input);
    assert.equal(take.last * 72, bytes.length);
    shots[role] = take;
    summary[role] = metrics;
  }
  const { base, prior, final } = shots;
  assert.equal(prior.trajectory, final.trajectory);
  assert.equal(summary.prior.motion, summary.final.motion);
  assert.deepEqual(prior.audio.events, final.audio.events);
  if (id === 'S6') assert(summary.final.rise[1] < 2.1);
  const first = base.rows.findIndex((row, i) =>
    row.position.some((x, k) => x !== final.rows[i].position[k]),
  );
  assert.equal(first, id === 'old-city' ? 323 : id === 'rail' ? 463 : -1);
  assert.equal(base.trajectory === final.trajectory, first === -1);
  return { shots, summary: { input, first, ...summary } };
}
