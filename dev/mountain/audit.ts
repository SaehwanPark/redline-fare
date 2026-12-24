import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { mountainOrder } from '../../src/shared/mountain-cars';
import { formatTime } from '../../src/shared/circuit/timing';
import type { RunReport } from './candidate';
import { checkRound } from './budget';
import { build, folder, hash, verifiedSite } from './site';

type Evidence = {
  manifest: ReturnType<typeof verifiedSite>['manifest'];
  notices: string;
  down: RunReport;
  up: RunReport;
  selection: {
    roster: string[];
    down: string;
    car: string;
    receipt: RunReport['receipt'];
    errors: string[];
  };
};
const output = 'docs/data/mountain/candidate.json.gz';
function saved(): Evidence {
  return JSON.parse(gunzipSync(readFileSync(output)).toString());
}
function fresh(): Evidence {
  const { manifest } = verifiedSite();
  // generate-licenses --dist appends the downloadable maps and software
  // notices to the source attribution. Verify both parts of the shipped file.
  const notices = readFileSync(join(build, 'ASSETS_LICENSE.md'), 'utf8');
  const source = readFileSync('ASSETS_LICENSE.md', 'utf8').replaceAll('\r\n', '\n');
  assert(notices.startsWith(source));
  assert.equal(
    manifest.files['assets-manifest.json']!.sha256,
    hash(readFileSync('assets-manifest.json')),
  );
  const read = <T>(name: string): T =>
    JSON.parse(readFileSync(join(folder, name + '.json'), 'utf8'));
  return { manifest, notices, down: read('down'), up: read('up'), selection: read('selection') };
}
function audit({ manifest: m, notices, down, up, selection }: Evidence) {
  assert.equal(m.version, '1.67.1');
  assert.match(m.revision, /^[0-9a-f]{40}$/);
  assert.match(m.zip, /^[0-9a-f]{64}$/);
  assert(m.bytes > 0 && m.bytes <= 50_000_000);
  assert.equal(
    Object.values(m.files).reduce((n, f) => n + f.bytes, 0),
    m.static,
  );
  assert(m.static <= 20 * 1024 * 1024);
  const road = hash(readFileSync('public/circuits/haruna.json'));
  assert.equal(m.files['circuits/haruna.json']!.sha256, road);
  assert.equal(m.files['licenses/haruna.json']!.sha256, road);
  assert.equal(m.files['ASSETS_LICENSE.md']!.sha256, hash(notices));
  assert(notices.includes('© OpenStreetMap contributors') && notices.includes('国土地理院'));
  assert(notices.includes('[Mount Haruna · Circuit Data Pack](licenses/haruna.json)'));
  for (const [, path] of notices.matchAll(/\]\((LICENSE|licenses\/[^)]+)\)/g))
    assert(m.files[path!], path);
  assert.equal(down.browser, up.browser);
  assert.deepEqual(selection.errors, []);
  assert.deepEqual(selection.roster, mountainOrder);
  assert.equal(selection.car, 'nsx');
  assert.match(selection.down, /1 \/ 2.+다운힐/);
  assert.equal(selection.receipt.zip, m.zip);
  assert.equal(selection.receipt.files['circuits/haruna.json'], road);
  for (const [name, sha] of Object.entries(selection.receipt.files))
    assert.equal(m.files[name]!.sha256, sha, name);
  for (const gl of [false, true]) {
    const { initial, bytes, errors, receipt, label, margin, result } = gl ? up : down;
    assert.deepEqual(errors, []);
    assert.deepEqual(
      [receipt.version, receipt.revision, receipt.zip],
      [m.version, m.revision, m.zip],
    );
    for (const [name, sha] of Object.entries(receipt.files))
      assert.equal(m.files[name]!.sha256, sha, name);
    const files = Object.keys(receipt.files);
    assert(files.includes('index.html') && files.some((n) => /^assets\/vendor-rapier-/.test(n)));
    assert(files.some((n) => /^assets\/mountain-session-.*\.js$/.test(n)));
    assert(files.includes('circuits/haruna.json') && !initial.includes('circuits/haruna.json'));
    assert.deepEqual(
      files.filter((f) => f.endsWith('.ogg')).sort(),
      ['kerb', 'shift', 'tyre', 'wake'].map((s) => 'audio/circuit-' + s + '.ogg'),
    );
    assert(initial.includes('index.html') && initial.every((n) => files.includes(n)));
    assert.equal(
      initial.reduce((n, f) => n + m.files[f]!.bytes, 0),
      bytes,
    );
    assert(bytes > 0 && bytes <= 20_000_000);
    assert.equal(result.seconds, 60);
    const stats = checkRound(result, gl);
    const reason = { swap: '역할 교대', pass: '유효 추월', breakaway: '3초 격차' }[stats.decision];
    assert(label.includes(reason), label);
    assert(margin.includes(stats.margin + ' s'), margin);
    console.log(
      result.backend,
      files.length,
      'verified files',
      bytes,
      'initial bytes',
      JSON.stringify(stats),
    );
  }
  const records = down.records;
  assert(records && down.citySpeed && Number.parseFloat(down.citySpeed) >= 5);
  assert.equal(formatTime(records.mountain.time), '8:16.205');
  assert(
    records.mountain.key.includes('mountain:haruna:1:forward:full:ff_compact:stock:1:Sport:3:'),
  );
  for (const value of [records.mountain.ghost, records.mountain.samples])
    assert.match(value, /^[0-9a-f]{64}$/);
  assert.equal(formatTime(records.gp.time), records.display);
  const archived = JSON.parse(
    gunzipSync(readFileSync('docs/data/competition/release/solo.json.gz')).toString(),
  );
  const lap = archived.results.roads.find(
    (row: { key: string; device: string; backend: string }) =>
      row.key === records.gp.key && row.device === 'keyboard' && row.backend === 'webgpu',
  );
  assert.equal(lap.candidate.version, '1.47.1');
  assert.deepEqual(
    [lap.candidate.zip, lap.lapSha256, lap.ghostSha256],
    [records.gp.source, records.gp.lap, records.gp.ghost],
  );
  console.log(
    m.version,
    m.revision,
    m.zip,
    formatTime(records.mountain.time),
    records.display,
    'city',
    down.citySpeed,
  );
}
const pack = process.argv.includes('--pack');
const evidence = pack || process.argv.includes('--local') ? fresh() : saved();
audit(evidence);
if (pack) writeFileSync(output, gzipSync(JSON.stringify(evidence), { level: 9 }));
