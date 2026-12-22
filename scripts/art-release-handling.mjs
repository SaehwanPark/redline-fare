// Check the three input types, 5-lap runs and both independent manoeuvre
// groups. Reuse the detailed 1.27.1 measurements only on exact equality.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { file, read, sha } from './art-camera-views.mjs';
import { captureReference, checkReference, lapData, lapId, verifyLap } from './art-lap-data.mjs';
import { platformEvidence } from './art-curb-courses.mjs';
import { packed, save } from './art-water-strikes.mjs';

const [version, root, controls] = process.argv.slice(2);
assert(/^\d+\.\d+\.\d+$/.test(version));
const archive = 'docs/metrics/' + version + '-release-handling.json.gz';
const baseline = packed('docs/metrics/1.25.0-control-laps.json.gz');
const { cases } = packed('docs/metrics/1.27.1-rail-regression.json.gz');
const analog = packed('docs/metrics/' + version + '-art-laps.json.gz');
const platform = platformEvidence();
const referenceCourses = new Map(platform.rows.map((r) => [r.name, r]));
const devices = ['keyboard', 'mouse', 'five'];

function manoeuvres(folder, reference) {
  const { runs, ...meta } = read(folder, 'results.json');
  assert.equal(runs.length, 720);
  const checks = runs.map((r, i) => {
    const { key, input, result } = reference.runs[i];
    assert.equal(r.key, key);
    assert.deepEqual(r, result);
    assert.deepEqual({ key, ...read(folder, key + '.json') }, { ...r, revision: meta.revision });
    const hash = file(folder, key + '.f64');
    assert.equal(hash, input);
    return { key, input: hash, measurement: sha(JSON.stringify(r)) };
  });
  return { meta, checks };
}

function practice(folder, build) {
  const current = join(folder, 'records');
  const { commit, summary, failed } = read(folder, 'compared/summary.json');
  assert.equal(commit, build.revision);
  assert.equal(failed, 0);
  const old = read(folder, '1.26.0', 'summary.json');
  const courses = summary.map(({ name, traceChanged, replayMatched, errors }) => {
    assert(replayMatched && !traceChanged);
    assert.deepEqual(errors, []);
    const original = read(folder, '1.26.0', name + '.json');
    assert.equal(original.commit, old.commit);
    const reference = referenceCourses.get(name);
    assert.deepEqual(original.config, reference.config);
    assert.equal(sha(JSON.stringify(original.input)), reference.before.input);
    assert.deepEqual(original.result, reference.before.result);
    const { config, input, result } = read(folder, 'records/courses', name + '.json');
    // The same 1.26.0 tape held through the longer stop must also produce
    // the new trace. That run is retained with the braking measurements.
    assert.equal(
      sha(JSON.stringify({ ...original.input, totalTicks: result.ticks })),
      reference.heldInput,
    );
    assert.deepEqual(config, original.config);
    for (const dir of ['records/courses', 'compared']) {
      const row = read(folder, dir, name + '.json');
      assert.equal(row.commit, commit);
      assert.deepEqual(row, { config, input, result, command: row.command, commit, errors: [] });
    }
    return {
      name,
      input: sha(JSON.stringify(input)),
      result,
      previousInput: reference.before.input,
    };
  });
  const mouse = read(folder, 'mouse/input.json');
  assert.deepEqual(mouse, read(current, 'browser/license-mouse/input.json'));
  const paid = ['gpu', 'gl'].map((k) => ({
    receipt: read(folder, 'mouse', k + '.json'),
    image: file(folder, 'mouse', k + '-paid.png'),
  }));
  return {
    courses,
    previous: old.commit,
    mouse,
    paid,
    pedal: read(current, 'browser/center/pedal.json'),
  };
}
function verifyPractice({ courses, previous, mouse, paid, pedal }, build) {
  assert.equal(previous, '536b03bfc8ee1cc9513db2beb9505a49d5ce6854');
  assert.equal(courses.length, 72);
  assert.equal(new Set(courses.map((s) => s.name)).size, 72);
  for (const { name, input, result, previousInput } of courses) {
    const { before, after } = referenceCourses.get(name);
    assert.equal(previousInput, before.input);
    assert.equal(input, after.input);
    assert.deepEqual(result, after.result);
    assert.equal(result.score, 100);
    assert.equal(result.gates.length, 29);
    for (const hash of [input, result.trace]) assert.match(hash, /^[0-9a-f]{64}$/);
  }
  const { skills, road, trip } = mouse;
  assert.deepEqual([skills.score, road.score, trip.progression.license], [100, 100, 'issued']);
  assert.equal(trip.progression.completedCalls, 1);
  assert.equal(trip.progression.wallet, trip.report.totalPayout);
  const tags = new Set();
  for (const r of pedal) {
    assert([20, 30, 60, 120].includes(r.hz) && ['w', 'ArrowUp'].includes(r.key));
    assert(['WebGPU', 'WebGL2'].includes(r.backend));
    assert(r.acceleration > 3 && r.acceleration <= 3.35 && r.speeds.at(-1) >= 130);
    tags.add([r.hz, r.key, r.backend].join('/'));
  }
  assert.equal(tags.size, 16);
  for (const [i, b] of ['WebGPU', 'WebGL2'].entries()) {
    const { image, receipt } = paid[i];
    assert.match(image, /^[0-9a-f]{64}$/);
    const { candidate, chrome, peak, ...outcome } = receipt;
    assert.equal(candidate.revision, build.revision);
    assert.equal(candidate.zip, build.zip);
    assert.equal(candidate.version, build.version);
    assert.equal(
      chrome,
      packed('docs/metrics/' + version + '-circuit-checks.json.gz').checks[i].cold.browser,
    );
    assert.deepEqual(outcome, {
      backend: b,
      skills: skills.score,
      road: road.score,
      frames: skills.frames.length + road.frames.length,
      trip: trip.frames.length,
      payout: trip.report.totalPayout,
      errors: [],
    });
    assert(peak > 0 && peak <= 100);
  }
}

function capture() {
  const { build } = read(root, 'S1-webgpu.trace.json');
  assert(controls, 'Supply the 1.25.0 v3 control runs');
  return {
    build,
    reference: captureReference(controls, baseline.runner),
    drives: devices.map((device) => lapData(join(root, 'laps-' + device))),
    career: practice(join(root, 'career'), build),
    diagnostics: cases.map((group) =>
      manoeuvres(join(root, group.unseen ? 'holdout' : 'exercises'), group),
    ),
  };
}

const data = root ? capture() : packed(archive);
const { build, drives, diagnostics } = data;
assert.equal(build.version, version);
verifyPractice(data.career, build);
assert.equal(build.revision, analog.revision);
if (!root) assert.deepEqual(build, packed('docs/metrics/' + version + '-art.json.gz').build);
assert.equal(drives.length, 3);
assert.equal(data.reference.length, 4);
const expected = new Map(baseline.after.map((r) => [r.key, r]));
const continuous = new Map(baseline.five.map((r) => [r.key, r]));
let ticks = 0;
for (const [i, group] of [analog.campaign, ...drives].entries()) {
  const five = i === 3;
  const remaining = five ? continuous : expected;
  assert.equal(group.length, 144);
  const { bytes, corners } = checkReference(group, data.reference[i], baseline.runner);
  const device = five || i === 0 ? 'analog' : devices[i - 1];
  for (const row of group) {
    const { r } = row,
      key = lapId(r);
    assert.equal(r.device, device);
    verifyLap(row, remaining.get(key), build.revision, five ? 5 : 1, five ? 14729 : 71);
    remaining.delete(key);
    ticks += r.ticks;
  }
  console.log(
    device,
    five ? 5 : 1,
    group.reduce((n, row) => n + row.r.ticks, 0),
    'ticks',
    bytes,
    'input bytes,',
    corners,
    'corners',
  );
}
assert.equal(expected.size + continuous.size, 0);
assert.equal(diagnostics.length, 2);
for (const [i, { meta, checks }] of diagnostics.entries()) {
  assert.deepEqual(meta, {
    revision: build.revision,
    driver: 2,
    seed: i ? 8039 : 71,
    assists: 'default',
    unseen: i === 1,
    repeat: true,
    fixed: null,
    record: true,
    failed: 0,
  });
  assert.equal(checks.length, 720);
  assert.equal(cases[i].unseen, meta.unseen);
  for (const [n, check] of checks.entries()) {
    const { key, input, result } = cases[i].runs[n];
    assert.equal(result.status, 'pass');
    assert.equal(result.physics, 3);
    assert.deepEqual(check, { key, input, measurement: sha(JSON.stringify(result)) });
  }
}
if (root) save(archive, data);
console.log(version, ticks, 'ticks, 432 single laps, 720 continuous laps and 1,440 manoeuvres');
