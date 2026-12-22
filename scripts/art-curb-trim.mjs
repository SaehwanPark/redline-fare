// One approach loses a draw because all shop trim misses the frustum.
// Prove both sides of the difference on the packaged games. Preserve the
// unmodified submissions and the complete per-frame digests of both runs.
import assert from 'node:assert/strict';
import { read, sha } from './art-camera-views.mjs';
import { packed } from './art-water-strikes.mjs';

const approach = 'anc_hw_30th_north';
const prior = '1.38.0';
const current = '1.39.0';
const controls = ['curb-trim', 'curb-bounds'];
const key = ({ target, backend }) => [target.pickup, target.stage, backend].join('-');
const selected = (r) => r.target.pickup === approach;

export function captureTrim(dir, rows) {
  return rows
    .filter(selected)
    .map((r) =>
      [prior, current].map((version) =>
        controls.map((folder) => read(dir, folder, version, key(r) + '.json')),
      ),
    );
}

export function checkTrimFrame(frame, source, index, live, bounds) {
  const { tick, x, z, count, draws, clip } = frame;
  assert.deepEqual({ tick, x, z }, { tick: source.tick, x: source.x, z: source.z });
  assert.equal(count, live ? (index < 146 ? 546 : 397) : index < 146 ? 115 : 106);
  if (bounds) {
    assert.equal(clip.length, 5);
    assert(clip.every(Number.isFinite));
    // w - x is strictly negative at all eight corners of every instance.
    assert(clip[1] < 0);
  } else assert.equal(clip, undefined);
  assert.equal(draws.length, 3);
  const [normal, probe, restored] = draws;
  for (const draw of draws) {
    assert.match(draw.hash, /^[0-9a-f]{64}$/);
    assert(Number.isInteger(draw.calls) && draw.calls > 0 && draw.calls <= 100);
    assert(Number.isInteger(draw.triangles) && draw.triangles > 0);
  }
  assert.equal(normal.calls, source.calls);
  assert.equal(probe.calls, normal.calls + (live ? 1 : -1));
  assert.equal(probe.triangles, normal.triangles + (live ? 1 : -1) * count * 10);
  assert.deepEqual(restored, { ...normal, hash: restored.hash });
  if (live) assert.equal(restored.hash, normal.hash);
  // In the previous build a control frame can already differ from its own
  // restoration. The hidden pass must be identical to one of the two.
  assert(probe.hash === normal.hash || probe.hash === restored.hash);
  return normal.hash !== restored.hash;
}

function verifyRun([original, repeat], ref, frames, manifest, responses) {
  const live = manifest.version === current;
  let changes = 0;
  for (const run of [original, repeat]) {
    assert.deepEqual(run.errors, []);
    assert.equal(run.chrome, ref.chrome);
    assert.equal(run.backend, ref.backend);
    assert.deepEqual(run.target, ref.target);
    assert.deepEqual(run.check, ref.check);
    responses(manifest.files, run.receipt);
    assert.equal(run.frames.length, frames.length);
    for (const [i, frame] of run.frames.entries()) {
      if (checkTrimFrame(frame, frames[i], i, live, run === repeat)) changes++;
      const normal = frame.draws[0];
      if (i === 0) {
        assert.equal(normal.calls, ref.check.drawCalls);
        assert.equal(normal.triangles, ref.check.triangles);
      }
      assert.equal(normal.triangles, original.frames[i].draws[0].triangles);
    }
  }
  return changes;
}

export function verifyTrim(data, groups, records, responses) {
  const history = packed('docs/metrics/1.38.0-curb-rides.json.gz');
  const previous = history.groups[2];
  const candidate = groups[2];
  assert.equal(candidate.manifest.version, current);
  assert.equal(previous.manifest.version, prior);
  assert.equal(previous.manifest.zip, packed('docs/metrics/1.38.0-art.json.gz').build.zip);
  const live = candidate.rows.filter(selected);
  assert.equal(live.length, 4);
  assert.equal(data.length, 4);
  const validated = new Map();
  let changes = 0;
  for (const [i, r] of live.entries()) {
    const name = key(r);
    const old = previous.rows.find((row) => key(row) === name);
    const original = groups[1].rows.find((row) => key(row) === name);
    assert.equal(old.digest, original.digest);
    const frames = history.records[old.digest];
    assert.deepEqual(frames, records[original.digest]);
    assert.equal(frames.length, 291);
    assert.equal(data[i].length, 2);
    for (const pair of data[i]) assert.equal(pair.length, 2);
    const [previousControl, currentControl] = data[i];
    changes += verifyRun(previousControl, old, frames, previous.manifest, responses);
    assert.equal(verifyRun(currentControl, r, records[r.digest], candidate.manifest, responses), 0);
    const expected = frames.map((f, j) => {
      const hidden = previousControl[0].frames[j].draws[1];
      const forced = currentControl[0].frames[j].draws[1];
      assert.equal(forced.calls, f.calls);
      assert.equal(hidden.calls, f.calls - 1);
      return { ...f, calls: hidden.calls };
    });
    assert.equal(sha(JSON.stringify(expected)), r.digest);
    assert.equal(old.check.drawCalls, r.check.drawCalls + 1);
    validated.set(name, old.check.drawCalls);
  }
  assert.equal(validated.size, 4);
  console.log(
    'Shop trim outside the right edge, 4 × 291 frames twice per build. Prior restoration changes',
    changes,
  );
  return validated;
}
