import { brakeControls } from './art-brake-controls.mjs';
import { resetTransition } from './river-transition.mjs';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { auditPerformance } from './art-performance.mjs';

const version = process.argv[2];
assert(/^\d+\.\d+\.\d+$/.test(version), 'Pass a published data version');
const read = (v, key) => readFileSync('docs/metrics/' + v + '-' + key + '.json.gz');
const hash = (data) => createHash('sha256').update(data).digest('hex');
const parse = (b) => JSON.parse(gunzipSync(b));
const { build, previous, files, report, gate, budget, contactsSha256, circuitBudgetSha256 } = parse(
  read(version, 'art'),
);
const raw = read(version === '1.26.0' ? '1.25.0' : version, 'circuit-performance');
assert.equal(version, build.version);
if (previous) {
  assert.equal(hash(raw), circuitBudgetSha256);
  const physics = files['S1-webgpu'].trace.state.physics;
  assert([2, 3].includes(physics));
  const reset = [
    '1.31.0',
    '1.31.1',
    '1.32.0',
    '1.32.1',
    '1.33.0',
    '1.33.1',
    '1.34.0',
    '1.34.1',
    '1.35.0',
    '1.35.1',
    '1.36.0',
    '1.36.1',
    '1.36.2',
    '1.37.0',
    '1.38.0',
    '1.39.0',
  ].includes(version);
  const rawImpacts = read(physics === 2 ? '1.26.0' : reset ? '1.31.0' : '1.27.1', 'art-impacts');
  assert.equal(hash(rawImpacts), contactsSha256);
  if (reset) {
    assert.equal(physics, 3);
    resetTransition(parse(read('1.27.1', 'art-impacts')), parse(rawImpacts));
  }
}
auditPerformance(build, budget, parse(raw));

const base = previous ? parse(read(previous.version, 'art')) : null;
if (base) assert.equal(base.build.zip, previous.zip);
if (version === '1.33.0') {
  assert.equal(previous.version, '1.32.0');
  Object.assign(base.files, brakeControls().files[previous.version]);
}
for (const list of [gate, report, Object.keys(files)]) assert.equal(list.length, 20);
for (const backend of ['webgpu', 'webgl2'])
  for (const scene of [
    'broad',
    'merge',
    'parkway',
    'old-city',
    'S1',
    'S2',
    'S3',
    'S4',
    'S5',
    'S6',
  ]) {
    const name = scene + '-' + backend;
    const { trace, result, sight } = files[name];
    const row = report.find((r) => r.name === name);
    const g = gate.find((r) => r.name === name);
    assert(g.ok && g.frames === sight.length && g.visiblePoints > 0);
    assert(g.b.range + 1 >= g.a.range * 0.9 && g.b.clipped <= g.a.clipped + 0.02);
    assert.deepEqual(trace.build, build);
    assert.equal(row.tick, result.tick);
    assert(
      result.backend.toLowerCase().endsWith(backend) &&
        row.calls === result.calls &&
        row.calls <= 100,
    );
    assert(existsSync('docs/images/art/' + version + '/' + name + '.jpg'));
    for (const k of ['input', 'trajectory']) {
      assert.equal(row[k], trace.state[k]);
      if (base) assert.equal(row[k], base.files[name].trace.state[k]);
    }
    if (base && row.cameraEqual)
      assert.deepEqual(trace.state.camera, base.files[name].trace.state.camera);
  }
console.log(version, build.revision, '20 views, 10 real-time runs, archive verified');
for (const { summary: r } of Object.values(budget))
  console.log(
    'city',
    r.backend,
    r.frames,
    r.p95Ms.toFixed(1),
    r.p99Ms.toFixed(1),
    r.worstFrame[1].toFixed(1),
    r.peakCalls,
    r.peakTriangles,
    r.peakHeapMiB?.toFixed(2) ?? 'n/a',
    r.scales.join('/'),
  );
for (const { summary: s } of Object.values(parse(raw)).flat())
  console.log(
    s.viewport.width,
    s.name,
    s.frames,
    s.p95,
    s.p99,
    s.max,
    s.calls,
    s.triangles,
    s.peakMiB.toFixed(2),
    s.scale.join('/'),
  );
