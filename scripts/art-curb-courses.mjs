import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';

const archive = 'docs/metrics/1.33.0-platform.json.gz';
const digest = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const baseline = '536b03bfc8ee1cc9513db2beb9505a49d5ce6854';
const read = (dir, key) => JSON.parse(readFileSync(join(dir, key + '.json'), 'utf8'));

async function tools(root) {
  const use = (k) => import(pathToFileURL(resolve(root, 'dev/headless/' + k + '.ts')).href);
  const { runCourse } = await use('course-run');
  const { checkRun, parseRecording } = await use('course-checks');
  const { sourceRevision } = await use('revision');
  return { runCourse, checkRun, parseRecording, revision: sourceRevision() };
}

async function replay(api, config, input, result) {
  let entry = 0;
  const prefix = createHash('sha256'),
    channels = new Float64Array(12 + 20 + 9);
  const run = await api.runCourse(config, input, (v, aligning, u) => {
    if (entry) return;
    const p = v.position,
      q = v.rotation;
    channels.set([
      v.tick,
      p.x,
      p.y,
      p.z,
      q.x,
      q.y,
      q.z,
      q.w,
      v.speedMs,
      v.yawRateRadS,
      v.totalCollisions,
      v.lastImpulseNs,
    ]);
    for (const [i, w] of v.wheels.entries())
      channels.set(
        [+w.grounded, w.normalLoadN, w.slipRatio, w.slipAngleRad, w.suspensionLength],
        12 + 5 * i,
      );
    channels.set(
      [
        u.throttle,
        u.brake,
        u.steer,
        u.handbrake,
        u.mouseSteerNorm,
        u.freelookYaw,
        u.freelookPitch,
        +u.isDigitalSteer,
        u.gearShiftRequest,
      ],
      32,
    );
    prefix.update(channels);
    if (aligning) entry = v.tick;
  });
  assert(entry > 0);
  assert.deepEqual(api.checkRun(run), []);
  assert.deepEqual(run.input, input);
  assert.deepEqual(run.result, result);
  return { entry, throughEntry: prefix.digest('hex'), input: digest(input), result };
}

async function collect(oldRoot, newRoot, first, last) {
  const a = await tools(oldRoot),
    b = await tools(newRoot);
  const original = read(first, 'summary'),
    current = read(last, 'summary');
  for (const [header, api] of [
    [original, a],
    [current, b],
  ]) {
    assert.equal(header.failed, 0);
    assert.equal(header.commit, api.revision);
    assert.equal(header.summary.length, 72);
  }
  const data = { before: a.revision, after: b.revision, rows: [] };
  for (const { name } of original.summary) {
    const load = (api, folder) => {
      const row = read(folder, name);
      assert.equal(row.commit, api.revision);
      return api.parseRecording(row);
    };
    const old = load(a, first),
      live = load(b, last);
    const { config } = live;
    assert.deepEqual(old.config, config);
    const before = await replay(a, config, old.input, old.result);
    const after = await replay(b, config, live.input, live.result);
    // Replay every historical control, then hold only its last value until
    // the car has actually stopped. Never edit or insert an input sample.
    const extended = { ...old.input, totalTicks: live.result.ticks };
    const held = await replay(b, config, extended, live.result);
    assert.equal(held.throughEntry, before.throughEntry);
    assert.equal(held.entry, before.entry);
    data.rows.push({ name, config, before, after, heldInput: held.input });
  }
  return data;
}

export function platformEvidence(data = JSON.parse(gunzipSync(readFileSync(archive)))) {
  assert.equal(data.before, baseline);
  assert.equal(data.rows.length, 72);
  assert.equal(new Set(data.rows.map((r) => r.name)).size, 72);
  for (const { before: a, after: b, heldInput } of data.rows) {
    assert.equal(a.entry, b.entry);
    assert.equal(a.throughEntry, b.throughEntry);
    assert.equal(a.result.score, 100);
    assert.equal(b.result.score, 100);
    assert.deepEqual(a.result.metrics, b.result.metrics);
    assert.deepEqual(a.result.gates.slice(0, -1), b.result.gates.slice(0, -1));
    for (const r of [a, b]) {
      assert.equal(r.result.gates.length, 29);
      assert.equal(r.result.gates.at(-1), r.result.ticks);
      assert(r.result.gates[27] < r.entry && r.entry < r.result.ticks);
      for (const k of [r.throughEntry, r.input, r.result.trace, heldInput])
        assert.match(k, /^[0-9a-f]{64}$/);
    }
    assert(b.result.ticks > a.result.ticks && b.result.ticks - b.entry <= 240);
  }
  return data;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length) {
    assert.equal(
      args.length,
      4,
      'Use node --import tsx with two sources followed by their course folders',
    );
    const data = platformEvidence(await collect(...args));
    writeFileSync(archive, gzipSync(JSON.stringify(data)));
  }
  const data = platformEvidence();
  const deltas = data.rows.map((r) => r.after.result.ticks - r.before.result.ticks);
  console.log(
    data.before,
    data.after,
    deltas.length,
    'identical approaches and measurements, added platform ticks',
    Math.min(...deltas),
    Math.max(...deltas),
  );
}
