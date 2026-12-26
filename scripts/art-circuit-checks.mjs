import { archivePath } from './archive-path.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

// Audit the replay against the existing public inputs, then link the UI,
// recovery and loading checks to the matching packaged build.
const [version, dir, base] = process.argv.slice(2);
assert(/^\d+\.\d+\.\d+$/.test(version));
const file = (v, kind) => join('docs', 'metrics', v + '-' + kind + '.json.gz');
const archive = (v, kind) => JSON.parse(gunzipSync(readFileSync(file(v, kind))));
const load = (...path) => JSON.parse(readFileSync(join(...path), 'utf8'));
const raw = (file) => gunzipSync(readFileSync(file));
const hash = (data) => createHash('sha256').update(data).digest('hex');
const output = 'circuit-checks';
const courses = ['gp', 'north', 'south'];
const backends = ['gpu', 'gl'];
const devices = version === '1.28.0' ? ['pad'] : ['pad', 'keyboard', 'mouse'];
const reference = archive('1.25.0', 'circuit-controllers').conditions;

// The Phase 14 capture used the individual tools' output directories.
// Later captures must use a frozen copy to avoid mixing separate runs.
function collect() {
  const { build } = load(dir, 'S1-webgpu.trace.json');
  assert.equal(hash(readFileSync(archivePath(version))), build.zip);
  const original = version === '1.28.0';
  const ui = original ? 'artifacts/browser' : join(dir, 'browser');
  const practice = load(original ? 'artifacts/circuits' : dir, 'practice.json');
  const inputs = [],
    checks = [];
  for (const id of courses) {
    for (const device of devices) {
      const base = join(dir, 'production', device === 'pad' ? id : id + '-' + device);
      const input = id + '-' + device + '.f64.gz';
      const bytes = raw(join(base, device + '.f64.gz'));
      assert(bytes.equals(raw(join('docs', 'metrics', '1.25.0-inputs', input))), input);
      const records = Object.fromEntries(backends.map((k) => [k, load(base, k + '.json')]));
      inputs.push({ input, inputSha256: hash(bytes), records });
    }
  }
  for (const k of backends) {
    const backend = k === 'gl' ? 'webgl2' : 'webgpu';
    const cold = load(original ? ui : dir, 'cold', 'local-' + backend + '.json');
    const credits = load(dir, 'credits', backend + '.json');
    const revisit = load(ui, 'circuit-controls', k + '-revisit.json');
    const runs = courses.map((id) => load(original ? join(ui, 'circuits') : ui, id, k + '.json'));
    const allocation = load(dir, 'allocations', backend + '.json');
    const before = base ? load(base, 'allocations', backend + '.json') : undefined;
    checks.push({ cold, credits, revisit, runs, allocation, before });
  }
  return { build, practice, inputs, checks };
}

const result = dir ? collect() : archive(version, output);
const { build, practice, inputs, checks } = result;
assert.equal(build.version, version);
assert.equal(practice.length, 192);
assert.deepEqual(practice, archive('1.25.0', 'circuit-runs').practice);
assert.equal(new Set(practice.map((p) => p.id + '-' + p.section)).size, 24);
assert.equal(new Set(practice.map((p) => p.id + '-' + p.section + '-' + p.car)).size, 192);
assert.equal(checks.length, 2);
const required = new Set(courses.flatMap((id) => devices.map((d) => id + '-' + d + '.f64.gz')));
for (const { input, inputSha256, records } of inputs) {
  const ref = reference.find((r) => r.input === input);
  assert(required.delete(input) && ref && ref.inputSha256 === inputSha256, input);
  assert.equal(hash(raw(join('docs', 'metrics', '1.25.0-inputs', input))), inputSha256);
  for (const k of backends) {
    const r = records[k],
      prior = ref.records[k];
    for (const field of [
      'device',
      'backend',
      'id',
      'car',
      'laps',
      'best',
      'splits',
      'ghostBytes',
      'frames',
      'simulated',
    ])
      assert.deepEqual(r[field], prior[field], input + ' ' + field);
    assert.equal(r.key, prior.key.replace(':1:2:', ':1:3:'));
    assert.equal(r.revision, build.revision);
    assert.equal(r.chrome, checks[0].cold.browser);
    for (const field of ['ghostSha256', 'lapSha256']) {
      assert.match(r[field], /^[0-9a-f]{64}$/);
      assert.equal(r[field], records.gpu[field]);
    }
    assert(r.calls > 0 && r.calls <= 100 && !r.errors.length);
    console.log(input, k, r.best, r.ghostBytes, r.calls);
  }
}
assert.equal(required.size, 0);
for (const [index, { cold, credits, revisit, runs, allocation, before }] of checks.entries()) {
  const name = index ? 'webgl2' : 'webgpu';
  const north = reference.find((r) => r.input === 'north-pad.f64.gz');
  if (version === '1.28.0') assert(before, 'Pass the 1.27.1 profile directory');
  if (before) {
    for (const field of ['backend', 'chrome', 'route', 'startFrame', 'frames', 'interval'])
      assert.deepEqual(before[field], allocation[field]);
  }
  assert.equal(allocation.backend, name);
  assert.equal(allocation.chrome, cold.browser);
  assert.equal(allocation.route.input, north.inputSha256);
  assert.equal(allocation.route.hud, north.records.gpu.samples.find((s) => s.drawn === 4920).hud);
  assert(
    allocation.frames === 3920 && allocation.startFrame === 1000 && allocation.interval === 4096,
  );
  assert.equal(cold.backend.toLowerCase(), name);
  assert.equal(credits.backend, name);
  assert.equal(credits.version, version);
  assert.equal(revisit.fallback, !!index);
  assert.equal(revisit.chrome, cold.browser);
  assert.equal(revisit.rows.length, 48);
  assert.equal(revisit.rows[23].jsEventListeners, revisit.rows[47].jsEventListeners);
  assert(!cold.errors.length && !credits.errors.length && !revisit.errors.length);
  assert(cold.wireBytes > 0 && Math.max(cold.wireBytes, cold.timingBytes) <= 20_000_000);
  assert.equal(runs.length, 3);
  for (const [j, r] of runs.entries()) {
    assert.equal(r.version, cold.browser);
    assert(r.stats.backendName.toLowerCase().endsWith(name));
    assert(!r.invalid.valid && r.invalid.lastFault === 'recovery');
    assert(r.end.valid === 1 && r.loaded.time === r.end.time && r.loaded.bytes > 0);
    assert(r.withGhost.drawCalls > r.withoutGhost.drawCalls && r.withGhost.drawCalls <= 100);
    assert(r.storage.corruptSkipped && r.storage.quotaSkipped && r.storage.bestPreserved > 0);
    for (const field of ['crashes', 'drill', 'end', 'loaded'])
      assert.deepEqual(r[field], checks[0].runs[j][field]);
    console.log(courses[j], name, r.loaded.bytes, r.withGhost.drawCalls, r.withoutGhost.drawCalls);
  }
}
if (dir) writeFileSync(file(version, output), gzipSync(JSON.stringify(result), { level: 9 }));
else assert.deepEqual(build, archive(version, 'art').build);
console.log(
  version,
  build.revision,
  practice.length,
  'practice repeats',
  inputs.length * 2,
  'packaged laps',
);
