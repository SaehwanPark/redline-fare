// Carry Phase 16's independent camera, visibility, lighting and control
// checks into the candidate. Retain both fixed-frame runs, including noise.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { checkAudio } from '../dev/browser/audio-checks.ts';
import { backends, file, read, cameraState, views, checkViews } from './art-camera-views.mjs';
import { controls, verifyControls, verifyHold } from './art-light-controls.mjs';
import {
  crossings,
  verifyCrossings,
  approachView,
  verifyApproaches,
} from './art-light-passages.mjs';
import { capturePins, verifyPins } from './art-pin-views.mjs';
import { frame } from './art-sheets.mjs';
import { packed, save } from './art-water-strikes.mjs';
import { delta, stable } from './art-zip-replay.mjs';
import { brakeControls } from './art-brake-controls.mjs';
import { riverTransition } from './river-transition.mjs';

const [version, dir, controlsDir] = process.argv.slice(2);
const moves = ['merge', 'parkway'];
assert(/^\d+\.\d+\.\d+$/.test(version));
const path = (v, kind) => 'docs/metrics/' + v + '-' + kind + '.json.gz';
const prior = (kind) => packed(path('1.30.0', kind));
const base = prior('integrated');
const archive = path(version, 'release-camera');

function captureRuntime(root, key) {
  const run = controls(root, key, 'repeated');
  const first = run.held.map(({ input }, index) => {
    const name = 'S2-' + key + (index ? '-80' : '');
    const before = join(root, 'still/drs-1', name);
    const after = join(root, 'repeated/drs-1', name);
    assert.deepEqual(read(before + '.trace.json'), input);
    return {
      image: file(before + '.png'),
      compare: delta(frame(before + '.png', 'null'), frame(after + '.png', 'null')),
      stats: read(before + '.hold.json'),
    };
  });
  return { ...run, first };
}

function collect(root) {
  const marks = prior('camera').approach.map(([, , ref]) => ref);
  const audio = read(root, 'audio.json');
  audio.radio = audio.radio.map((url) => new URL(url).pathname);
  return {
    controls: {
      live: views(controlsDir, false, moves),
      reduced: views(join(controlsDir, 'reduced'), false, moves),
      pins: capturePins(join(controlsDir, 'axes')),
    },
    live: views(root),
    hood: views(join(root, 'hood'), true),
    reduced: views(join(root, 'reduced')),
    quiet: views(join(root, 'reduced-hood'), true),
    pins: capturePins(join(root, 'axes')),
    crossings: crossings(root),
    approach: marks.map((r) => approachView(root, 'aim', r)),
    linear: marks.map((r) => (r.key.startsWith('gp-') ? approachView(root, 'depth', r) : null)),
    runs: backends.map((key) => captureRuntime(root, key)),
    visibility: read(root, 'visibility', 'stats.json'),
    audio,
  };
}
const report = dir ? collect(join(dir, 'mesh')) : packed(archive);
const build = report.live.build;
const chrome = report.live.results['broad-webgpu'].chrome;
assert.equal(build.version, version);
const old = prior('art');
// Only the two drives that started during a pickup have a new start.
const paired = brakeControls().files['1.30.0'];
for (const name of ['live', 'reduced']) {
  const control = report.controls[name];
  assert.deepEqual(control.build, base.live.build);
  assert.deepEqual(Object.keys(control.results).sort(), Object.keys(paired).sort());
  for (const [key, row] of Object.entries(control.results)) {
    const state = paired[key].trace.state;
    assert.equal(row.input, state.input);
    assert.equal(row.trajectory, state.trajectory);
    assert.equal(row.signature, cameraState(state).signature);
    assert.equal(row.reducedMotion, name === 'reduced');
    if (name === 'live') {
      assert.deepEqual(row.camera, state.camera);
      assert.equal(row.image, paired[key].png);
    }
    base[name].results[key] = row;
  }
}
Object.assign(old.files, paired);
const fresh = dir ? null : packed(path(version, 'art'));
const signatures = new Map();
for (const [key, row] of Object.entries(base.live.results)) {
  const a = old.files[key].trace;
  const b = dir ? read(dir, key + '.trace.json') : fresh.files[key].trace;
  assert.deepEqual(a.build, base.live.build);
  assert.deepEqual(b.build, build);
  assert.equal(row.chrome, chrome);
  assert.deepEqual(b.state, riverTransition(a, b), key);
  assert.equal(row.signature, cameraState(a.state).signature);
  signatures.set(key, cameraState(b.state).signature);
}

// Only the checked river collision inventory can change the state digest.
// Validate each camera against that digest and against its own old frames.
for (const [name, reduce] of [
  ['live', false],
  ['hood', false],
  ['reduced', true],
  ['quiet', true],
]) {
  const sample = report[name];
  assert.deepEqual(sample.build, build);
  const results = {};
  for (const [key, row] of Object.entries(base[name].results)) {
    assert.equal(row.signature, base.live.results[key].signature);
    results[key] = { ...row, signature: signatures.get(key) };
    const current = sample.results[key];
    assert.match(current.image, /^[a-f0-9]{64}$/);
    assert.deepEqual(current, { ...results[key], image: current.image }, name + ' ' + key);
  }
  checkViews(name, { results }, sample, reduce);
}

verifyCrossings([base.crossings[1][1], report.crossings], base.live.build, build, chrome);
verifyApproaches(
  base.approach,
  report.approach,
  report.linear.map((r, i) => (r ? [base.linear[i][1], r] : null)),
  base.live.build,
  build,
  chrome,
);
const axes = report.controls.pins[0].summary;
assert.deepEqual(
  axes.map(({ scene, variant }) => [scene, variant]),
  base.axes.map(({ scene, variant }) => [scene, variant]),
);
for (const [i, run] of report.controls.pins.entries()) {
  const original = prior('pickup-pins')[1][i];
  for (const [j, entry] of axes.entries())
    if (!moves.includes(entry.scene)) {
      assert.deepEqual(entry, original.summary[j]);
      const stripCost = ({ peakCalls, ...frame }) => {
        assert(peakCalls >= frame.calls && peakCalls <= 100);
        return frame;
      };
      assert.deepEqual(run.samples[j].map(stripCost), original.samples[j].map(stripCost));
    }
}
verifyPins(
  [report.controls.pins, report.pins],
  [
    { view: base.live, expected: axes, label: base.live.build.version },
    { view: report.live, expected: axes, label: version },
  ],
);

assert.equal(report.runs.length, 2);
assert.equal(report.visibility.length, 8);
for (const [i, key] of backends.entries()) {
  const run = report.runs[i];
  verifyControls(run, key, report.live);
  assert.equal(run.first.length, 2);
  for (const [index, priorRun] of run.first.entries()) {
    const same = priorRun.image === run.held[index].image;
    if (same) assert.equal(priorRun.compare.changed, 0);
    assert(stable(priorRun.compare));
    verifyHold(priorRun.stats, key, index);
    console.log(key, index ? 80 : 100, 'held 2 × 120', priorRun.compare);
  }
  for (const [j, time] of ['12:30', '18:00', '01:00', '07:30'].entries()) {
    const r = report.visibility[4 * i + j];
    assert.equal(r.time, time);
    assert(r.backend.toLowerCase().endsWith(key));
    assert(r.drawCalls > 0 && r.drawCalls <= 100 && r.paint >= 950);
    if (j === 1 || j === 2) assert(r.road > 8 && r.wall > 5 && r.trunk > r.road + 5);
  }
}
const { audio } = report;
assert.equal(audio.chrome, chrome);
checkAudio(audio.radio, audio.readings);
console.log(version, build.zip, 'camera, guide, lighting, motion, idle and audio passed');
if (dir) save(archive, report);
