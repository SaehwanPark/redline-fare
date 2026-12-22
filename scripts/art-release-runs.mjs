import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { checkResponses } from './art-curb-rides.mjs';
import { brakeEvidence } from './art-braking.mjs';
import { captureCurbs, verifyCurbs } from './art-curb-views.mjs';
import { lapReference } from './art-lap-reference.mjs';
import { circuitSamples, citySamples } from './art-drive-samples.mjs';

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
const priorRates = archive('1.25.0', 'circuit-refresh').groups;
const priorDevices = archive('1.25.0', 'circuit-controllers').conditions;
const historicLaps = lapReference();
const intermediate = archive('1.28.0', 'circuit-checks').inputs;
const home = archive(version, 'city-checks');

// All four presentation rates repeat exactly the same 100 ms axis samples.
// Compare input bytes to the shipped 1.25.0 tape before archiving the results.
function captureRates() {
  return priorRates.map(({ input, runs }) => {
    const folder = join(dir, 'production', runs[0].id + '-refresh');
    const bytes = raw(join(folder, 'pad.f64.gz'));
    assert(raw(join('docs/metrics/1.25.0-inputs', input)).equals(bytes));
    return {
      input,
      inputSha256: digest(bytes),
      runs: runs.map(({ backend, hz }) =>
        read(folder, (backend === 'webgpu' ? 'gpu' : 'gl') + '-' + hz + 'hz.json'),
      ),
    };
  });
}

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
  return {
    manifest,
    cityInputs,
    city,
    north,
    northInput: digest(input),
    previous,
    rates: captureRates(),
    curbs: captureCurbs(dir, home.anchors, version),
  };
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
for (const {
  revisit: { rows },
} of circuit.checks) {
  const pair = ({ course, car }) => course + '/' + car;
  assert.equal(rows.length, 48);
  assert.equal(new Set(rows.slice(0, 24).map(pair)).size, 24);
  assert.equal(new Set(rows.map((r) => r.time)).size, 4);
  for (const [i, first] of rows.slice(0, 24).entries()) {
    const second = rows[i + 24];
    assert.equal(pair(first), pair(second));
    assert.equal(first.time, second.time);
    assert.equal(first.jsEventListeners, second.jsEventListeners);
  }
}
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
  checkResponses(files, { files: seen, ranges, cached });
}
function drive(record, ref) {
  response(record.candidate);
  assert.equal(record.chrome, chrome);
  assert.equal(record.revision, revision);
  assert.equal(record.key, ref.key.replace(':1:2:', ':1:3:'));
  assert.deepEqual(record.errors, []);
  circuitSamples(record);
  for (const field of [
    'backend',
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
    assert.deepEqual(record[field], ref[field], ref.id + ' ' + field);
}
const cityChecks = archive(version, 'city-checks');
assert.deepEqual(cityChecks.build, build);
assert.equal(cityChecks.browsers.length, 2);
for (const browser of cityChecks.browsers) {
  assert.equal(browser.rides.length, 2);
  for (const ride of browser.rides) response(ride.candidate);
}
const handling = archive(version, 'release-handling');
assert.deepEqual(home.build, build);
verifyCurbs(data.curbs, home.anchors, build, chrome, response);
assert.deepEqual(handling.build, build);
assert.equal(handling.career.paid.length, 2);
for (const { receipt } of handling.career.paid) response(receipt.candidate);
assert.equal(intermediate.length, 3);
assert.equal(circuit.inputs.length, 9);
for (const group of circuit.inputs) {
  const prior = priorDevices.find((row) => row.input === group.input);
  assert(prior);
  const other = intermediate.find((row) => row.input === group.input);
  // The Phase 14 browser matrix recorded the three pad runs only.
  assert.equal(!!other, group.input.endsWith('-pad.f64.gz'));
  if (other) assert.equal(other.inputSha256, prior.inputSha256);
  for (const key of ['gpu', 'gl']) {
    drive(group.records[key], { ...prior.records[key], ...historicLaps.get(group.input) });
    if (other) drive(group.records[key], other.records[key]);
  }
}
assert.equal(data.rates.length, 3);
const seenRates = new Set();
let frames = 0;
for (const [i, { input: filename, inputSha256, runs }] of data.rates.entries()) {
  const baseline = priorRates[i];
  assert.equal(filename, baseline.input);
  const bytes = raw(join('docs/metrics/1.25.0-inputs', filename));
  assert.equal(inputSha256, digest(bytes));
  assert.equal(inputSha256, baseline.inputSha256);
  assert.equal(runs.length, 8);
  for (const [j, r] of runs.entries()) {
    drive(r, baseline.runs[j]);
    assert(backends.includes(r.backend) && [20, 30, 60, 120].includes(r.hz));
    assert.equal(r.inputHz, 10);
    assert.equal(r.frames / r.hz, bytes.length / (24 * r.inputHz));
    seenRates.add([r.id, r.backend, r.hz].join('/'));
    frames += r.frames;
  }
}
assert.equal(seenRates.size, 24);
assert.equal(frames, 598092);
console.log('24 refresh-rate comparisons', frames, 'frames');

function oldSaves(rows, backend) {
  const order = [first, mid, build, first, build, mid];
  assert.equal(rows.length, 6);
  const career = earlier.cityInputs.trips[0].progression;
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
assert.deepEqual(cityInputs, brakeEvidence().keys);
const receipts = cityInputs.trips.map(({ frame, progression, report }) => ({
  call: report.callId,
  wallet: progression.wallet,
  net: report.totalPayout,
  frame,
}));
assert.equal(city.length, 2);
assert.equal(north.length, 2);
const northProgress = (run) => run.samples.map(({ drawn, hud, calls }) => ({ drawn, hud, calls }));
assert.deepEqual(northProgress(north[0]), northProgress(north[1]));
assert.equal(previous.length, 2);
for (const [i, backend] of backends.entries()) {
  const c = city[i],
    n = north[i];
  response(c.candidate);
  assert.equal(c.browser, chrome);
  assert.equal(n.backend, backend);
  assert.equal(c.backend, backend);
  assert.equal(c.engine, 'chrome');
  assert.equal(c.accelerated, false);
  assert.equal(c.reload, true);
  assert(
    c.elapsed >= 1800 && n.wallSeconds >= 1800 && n.simulated >= 1800 && c.simulatedSeconds >= 1800,
  );
  assert(c.peakCalls > 0 && c.peakCalls <= 100);
  assert.equal(c.frames, cityInputs.frames.length);
  assert.equal(c.frames * c.frameMs, c.simulatedSeconds * 1000);
  assert.equal(c.checks.length, 8);
  assert.deepEqual(c.checks, receipts);
  assert.deepEqual(c.errors, []);
  citySamples(c);
  assert.equal(n.samples.at(-1).drawn, n.frames);
  assert.equal(input.length, n.frames * 3 * 8);
  drive(n, {
    ...earlier.north.records[i ? 'gl' : 'gpu'],
    ...historicLaps.get(earlier.north.input),
  });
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
console.log(
  version,
  zip,
  '22 distribution drives, 2 first fares, 24 refresh-rate comparisons, 12 save and record checks',
);
