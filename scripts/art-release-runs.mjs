import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';

const [version, dir] = process.argv.slice(2);
const digest = (data) => createHash('sha256').update(data).digest('hex');
const raw = (path) => gunzipSync(readFileSync(path));
const metrics = (v, name) => join('docs', 'metrics', v + '-' + name + '.json.gz');
const archive = (v, name) => JSON.parse(raw(metrics(v, name)));
const read = (...parts) => JSON.parse(readFileSync(join(...parts), 'utf8'));
const earlier = archive('1.25.0', 'endurance');
const legacy = read('docs', 'metrics', '1.25.0-versions.json')[1];
const backends = ['webgpu', 'webgl2'];
const input = raw(join('docs', 'metrics', '1.25.0-inputs', earlier.north.input));
assert.equal(digest(input), earlier.north.inputSha256);
const name = 'release-runs';

function collect() {
  const manifest = read(dir, 'candidate.json');
  const zip = readFileSync('artifacts/redline-fare-' + version + '.zip');
  assert.equal(manifest.zip, digest(zip));
  assert.equal(manifest.bytes, zip.length);
  const c = join(dir, 'endurance');
  const n = join(dir, 'production', 'north-30min');
  const cityInputs = read(c, 'chrome-inputs.json');
  assert.deepEqual(cityInputs, read(c, 'chrome-webgl2-inputs.json'));
  const city = ['chrome', 'chrome-webgl2'].map((id) => read(c, id + '.json'));
  assert(raw(join(n, 'pad.f64.gz')).equals(input));
  const north = ['gpu', 'gl'].map((id) => read(n, id + '.json'));
  const previous = backends.map((backend) => read(dir, 'previous', backend + '.json'));
  return { manifest, cityInputs, city, north, northInput: digest(input), previous };
}
const data = dir ? collect() : archive(version, name);
const { manifest, cityInputs, city, north, northInput, previous } = data;
const { files, revision, zip } = manifest;
assert.equal(manifest.version, version);
assert.equal(northInput, digest(input));
const build = { version, revision, zip };
const views = archive(version, 'release-views');
assert.deepEqual(views.after.manifest, manifest);
const repeat = views.before.manifest;
const historical = archive('1.26.0', 'art').build;
assert.equal(repeat.zip, historical.zip);
assert.equal(repeat.version, historical.version);
const first = { ...historical, revision: repeat.revision };
const mid = archive('1.30.0', 'art').build;
const circuit = archive(version, 'circuit-checks');
assert.deepEqual(circuit.build, build);
const chrome = circuit.checks[0].cold.browser;
const entries = Object.keys(files);
assert.equal(entries.length, 32);
assert.equal(
  manifest.static,
  Object.values(files).reduce((a, b) => a + b.bytes, 0),
);
assert(manifest.bytes <= 50_000_000 && manifest.static <= 20 * 1024 * 1024);

function response(evidence) {
  const { files: seen, ranges, cached, ...source } = evidence;
  assert.deepEqual(source, build);
  assert(seen['index.html']);
  for (const prefix of ['assets/index-', 'assets/vendor-rapier'])
    assert(Object.keys(seen).some((key) => key.startsWith(prefix) && key.endsWith('.js')));
  for (const [key, sum] of Object.entries(seen)) assert.equal(sum, files[key].sha256, key);
  for (const name of cached) assert(seen[name]);
  for (const item of ranges) {
    const r = /^(.+\.ogg) bytes (\d+)-(\d+)\/(\d+)$/.exec(item);
    assert(r && seen[r[1]] && +r[2] <= +r[3] && +r[3] < +r[4]);
    assert.equal(+r[4], files[r[1]].bytes);
  }
}
assert.equal(circuit.inputs.length, 9);
for (const group of circuit.inputs)
  for (const key of ['gpu', 'gl']) response(group.records[key].candidate);

function oldSaves(rows, backend) {
  const order = [first, mid, build, first, build, mid];
  assert.equal(rows.length, 6);
  const career = cityInputs.trips[0].progression;
  for (const [i, r] of rows.entries()) {
    assert.equal(r.chrome, chrome);
    assert.equal(r.version, order[i].version);
    assert.equal(r.siteFiles, 32);
    assert.equal(
      r.siteBytes,
      order[i] === build ? manifest.static : order[i] === first ? repeat.static : 10_656_603,
    );
    assert.deepEqual(r.build, order[i]);
    assert.equal(r.start.backend, backend);
    assert.equal(
      r.key,
      i === 0 || i === 3 ? legacy.key : legacy.key.replace(':gp:1:2:', ':gp:1:3:'),
    );
    assert.equal(r.lap, legacy.lapSha256);
    assert.equal(r.ghost, legacy.ghostSha256);
    assert.equal(r.records, i === 0 ? 1 : 2);
    assert.equal(r.start.ghost, i < 2 ? '첫 유효 랩 이후 표시' : '개인 최고 고스트 표시');
    assert.equal(r.start.hud, i < 2 ? '개인 최고–:––.–––' : '개인 최고3:45.039');
    assert.deepEqual(JSON.parse(r.career), career);
    if (order[i] === build) {
      assert.equal(r.exported.format, 'redline-fare');
      assert.equal(r.exported.version, 2);
      assert.deepEqual(r.exported.progress, career);
    }
  }
}
assert.deepEqual(cityInputs, earlier.cityInputs);
assert.equal(city.length, 2);
assert.equal(north.length, 2);
assert.equal(previous.length, 2);
for (const [i, backend] of backends.entries()) {
  const c = city[i],
    n = north[i];
  response(c.candidate);
  response(n.candidate);
  assert.equal(c.browser, chrome);
  assert.equal(n.chrome, chrome);
  assert.equal(n.revision, revision);
  assert.equal(n.backend, backend);
  assert.equal(c.backend, backend);
  assert.equal(c.engine, 'chrome');
  assert.equal(c.accelerated, false);
  assert.equal(c.reload, true);
  assert(
    c.elapsed >= 1800 && n.wallSeconds >= 1800 && n.simulated >= 1800 && c.simulatedSeconds >= 1800,
  );
  assert(c.peakCalls > 0 && n.calls > 0 && c.peakCalls <= 100 && n.calls <= 100);
  assert.equal(c.frames, cityInputs.frames.length);
  assert.equal(c.frames * c.frameMs, c.simulatedSeconds * 1000);
  assert.equal(c.checks.length, 8);
  assert.deepEqual(c.checks, earlier.city[i].checks);
  assert.deepEqual(c.errors, []);
  assert.deepEqual(n.errors, []);
  assert.equal(c.samples.at(-1).frame, c.frames);
  assert.equal(n.samples.at(-1).drawn, n.frames);
  assert.equal(input.length, n.frames * 3 * 8);
  const ref = earlier.north.records[i ? 'gl' : 'gpu'];
  for (const field of [
    'id',
    'car',
    'device',
    'laps',
    'best',
    'splits',
    'ghostBytes',
    'ghostSha256',
    'lapSha256',
    'inputHz',
    'hz',
    'frames',
    'period',
    'simulated',
  ])
    assert.deepEqual(n[field], ref[field], field);
  assert.equal(n.key, ref.key.replace(':north:1:2:', ':north:1:3:'));
  oldSaves(previous[i], backend);
  console.log(
    backend,
    c.elapsed,
    n.wallSeconds,
    c.peakCalls,
    n.calls,
    c.checks.at(-1).wallet,
    n.best,
    n.ghostBytes,
  );
}
if (dir) writeFileSync(metrics(version, name), gzipSync(JSON.stringify(data), { level: 9 }));
else assert.deepEqual(archive(version, 'art').build, build);
console.log(version, zip, '22 distribution drives, 12 save and record checks');
