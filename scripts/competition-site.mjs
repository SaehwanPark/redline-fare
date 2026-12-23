import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { file, read, sha } from './art-camera-views.mjs';
import { packed } from './art-water-strikes.mjs';
import { archive, manifest as previous, roads, legends } from './legends-proof.mjs';
import { backends, evidence, verified, verifySite } from './competition-proof.mjs';

const prior = packed(join(archive, 'interface.json.gz'));
assert.equal(prior.zip, previous.zip);

function collect(dir) {
  const other = argv[3];
  assert(other && !other.startsWith('--') && other !== dir, 'Supply the separate rebuild folder');
  const rebuilt = verifySite(other);
  const catalog = read('assets-manifest.json');
  const base = readFileSync('ASSETS_LICENSE.md', 'utf8');
  const notices = readFileSync(join(dir, 'site', 'ASSETS_LICENSE.md'), 'utf8');
  assert(notices.startsWith(base));
  const sources = {};
  for (const asset of catalog.assets)
    if (asset.download) sources[asset.download] = file(asset.path);
  for (const path of Object.keys(rebuilt.files)) {
    if (existsSync(join('public', path))) sources[path] = file('public', path);
  }
  for (const sw of catalog.software)
    sources[sw.notice] = file(sw.notice.replace(/^licenses\//, 'node_modules/'));
  sources['assets-manifest.json'] = file('assets-manifest.json');
  const browser = backends.map((backend) => {
    const prefix = backend === 'webgpu' ? 'gpu' : 'gl';
    const { url, assets, ...load } = read(dir, 'cold', 'local-' + backend + '.json');
    const files = assets.map(({ url: request, ...a }) => {
      assert(request.startsWith(url));
      return { ...a, path: request.slice(url.length) || 'index.html' };
    });
    const exams = ['license', 'license-quota'].flatMap((folder) =>
      ['ko', 'en'].map((lang) => read(dir, folder, prefix + '-' + lang + '.json')),
    );
    return {
      all: read(dir, backend + '-files.json'),
      cold: { ...load, assets: files },
      exams,
      credits: read(dir, 'credits', backend + '.json'),
      backup: read(dir, 'backups', backend + '.json'),
      mouse: read(dir, 'license-mouse', prefix + '.json'),
    };
  });
  const logs = {};
  for (const key of ['verify', 'package', 'second-package', 'journeys', 'issue-license', 'mcp']) {
    const text = readFileSync(join(dir, 'logs', key + '.log'), 'utf8');
    logs[key] = text
      .split('\n')
      .filter((s) =>
        /passed|violations|SHA-256|Skills 100|completedCalls:|activeVehicleId:|totalStars:|wallet:|totalEarnings:|ownedVehicleIds:|ff_compact:/.test(
          s,
        ),
      );
  }
  return {
    rebuilt,
    sources,
    notices,
    manifestText: readFileSync('assets-manifest.json', 'utf8'),
    logs,
    wheels: read(dir, 'geometry', 'wheels.json'),
    browser,
  };
}

function distribution({ rebuilt, sources, notices, manifestText, logs, wheels }, manifest) {
  assert.deepEqual(rebuilt, manifest);
  const { files, zip } = manifest;
  const catalog = JSON.parse(manifestText);
  assert.equal(sha(manifestText), files['assets-manifest.json'].sha256);
  assert.equal(sha(notices), files['ASSETS_LICENSE.md'].sha256);
  for (const [path, hash] of Object.entries(sources)) assert.equal(files[path].sha256, hash, path);
  assert.equal(catalog.assets.length, 164);
  assert.equal(catalog.software.length, 5);
  assert.equal(catalog.assets.filter((a) => a.download).length, 8);
  for (const a of catalog.assets) assert(a.author && a.sourceUrl && a.license);
  for (const a of [...catalog.assets, ...catalog.software]) {
    const path = a.download ?? a.notice;
    if (!path) continue;
    assert(notices.includes('](' + path + ')'));
    assert.equal(sources[path], files[path].sha256, path);
  }
  let ghosts = 0;
  for (const [path, info] of Object.entries(files)) {
    assert(!/^(dev|tests?|node_modules)\/|\.map$|\bmcp\b/.test(path));
    if (!path.startsWith('circuits/')) continue;
    assert.equal(sources[path], info.sha256, path);
    const a = catalog.assets.find((a) => a.path === 'public/' + path);
    assert(a, path);
    if (path.startsWith('circuits/ghosts/')) {
      assert(a.lazy && a.license.includes('MIT (simulation output)'));
      assert(a.author.includes('OpenStreetMap contributors') && a.author.includes('LVermGeoRP'));
      assert(a.license.includes('ODbL-1.0') && a.license.includes('dl-de/by-2-0'));
      ghosts++;
    }
  }
  assert.equal(ghosts, 39);
  for (const key of ['verify', 'package', 'second-package']) {
    const msg = logs[key].join('\n');
    assert(msg.includes('Boundary audit passed: 0 violations.'));
    if (key === 'verify') assert(/89 passed \(89\)/.test(msg) && /388 passed \(388\)/.test(msg));
    else assert(msg.includes(zip));
  }
  assert(logs.mcp.join(' ').includes('9 stdio tools passed'));
  assert(
    logs['issue-license'].join(' ').includes('Skills 100 Road 100 First trip 20279 ticks 162 USD'),
  );
  const trips = logs.journeys.join('\n');
  for (const expected of [
    "activeVehicleId: 'rr_classic'",
    'completedCalls: 14',
    'totalEarnings: 2180',
    'wallet: 190',
    'turbo: 1',
  ])
    assert(trips.includes(expected));
  assert.equal(wheels.seed, 71);
  const models = new Set(wheels.rows.flatMap((r) => r.opponents));
  assert.deepEqual(models, new Set([...roads, ...legends]));
  assert.equal(
    wheels.rows.reduce((n, r) => n + r.vertices, 0),
    613824,
  );
  for (const r of wheels.rows) {
    assert(r.drift < 2e-8 && r.opponents.length === 7);
    assert.deepEqual(r.distances, [12, 84, 96, 84, 70, 510, 210, 10]);
  }
  console.log(
    'Identical archive and files',
    zip,
    manifest.bytes,
    manifest.static,
    'ghosts',
    ghosts,
    'increase over 1.40.1',
    manifest.bytes - previous.bytes,
    manifest.static - previous.static,
  );
  return catalog;
}

function check(data, m) {
  const assets = distribution(data, m);
  assert.equal(data.browser.length, 2);
  for (const [index, backend] of backends.entries()) {
    const { all, cold, credits, backup, mouse, exams } = data.browser[index];
    verified(all, m, Object.keys(m.files));
    assert.equal(all.backend, backend);
    assert.equal(all.bytes, m.static);
    assert.deepEqual(all.received, m.files);
    assert(all.calls[backend] > 0);
    verified(cold, m);
    assert.equal(cold.backend.toLowerCase(), backend);
    assert(!cold.isolated && cold.wireBytes > 0 && cold.wireBytes <= 20000000);
    assert(cold.timingBytes > 0 && cold.timingBytes <= 20000000);
    assert(
      cold.assets.every((a) => a.status === 200 && a.bytes > 0 && !a.path.startsWith('circuits/')),
    );
    assert.deepEqual(
      cold.assets.map((a) => a.path).sort(),
      Object.keys(cold.candidate.files).sort(),
    );
    assert.equal(
      cold.assets.reduce((n, r) => n + r.bytes, 0),
      cold.wireBytes,
    );
    verified(
      credits,
      m,
      assets.software.map((s) => s.notice),
    );
    assert.deepEqual(
      [credits.backend, credits.version, credits.assets],
      [backend, m.version, assets.assets.length],
    );
    assert.deepEqual(credits.notices, ['Figtree', ...assets.software.map((s) => s.name)]);
    assert.deepEqual(credits.downloads, ['map', 'markdown', 'manifest', 'all notices']);
    const ref = prior.results.city[index];
    verified(backup, m);
    for (const k of [
      'backend',
      'invalidRejected',
      'garage',
      'wallet',
      'completed',
      'totalStars',
      'restore',
      'protected',
    ])
      assert.deepEqual(backup[k], ref.backup[k]);
    assert.equal(exams.length, 4);
    for (const [j, r] of exams.entries()) {
      verified(r, m);
      for (const k of ['fallback', 'en', 'quota', 'full', 'progression', 'firstFare'])
        assert.deepEqual(r[k], ref.exams[j][k], k);
      assert(r.peak > 0 && r.peak <= 100);
    }
    verified(mouse, m);
    for (const k of ['backend', 'skills', 'road', 'frames', 'trip', 'payout'])
      assert.deepEqual(mouse[k], ref.mouse[k]);
    assert(mouse.peak > 0 && mouse.peak <= 100);
    console.log(
      backend,
      'cold',
      cold.wireBytes,
      cold.timingBytes,
      'exams',
      exams.length,
      'credits',
      credits.assets,
      'backups',
      backup.completed,
      backup.invalidRejected,
      'garage',
      backup.garage,
    );
  }
}

evidence('site', collect, check);
