import assert from 'node:assert/strict';
import { argv } from 'node:process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { read, file, sha } from './art-camera-views.mjs';
import { packed } from './art-water-strikes.mjs';
import { evidence, manifest, served, backends, catalog } from './legends-proof.mjs';

const controls = read('docs/data/legends/menu/controls.json');
const failures = read('docs/data/legends/menu/storage.json');
const assets = read('assets-manifest.json');
const delayed = ['menu', 'stylesheet', 'preview', 'body', 'course', 'reference'];

function initialLoad(dir, backend) {
  const { url, assets, ...record } = read(dir, 'cold', 'local-' + backend + '.json');
  // Keep the requested files, excluding the local server's ephemeral port.
  const files = assets.map(({ url: request, ...item }) => {
    assert(request.startsWith(url));
    return { ...item, path: request.slice(url.length) || 'index.html' };
  });
  return { ...record, assets: files };
}

function capture(dir) {
  const base = readFileSync('ASSETS_LICENSE.md', 'utf8');
  const shipped = readFileSync(join(dir, 'site', 'ASSETS_LICENSE.md'), 'utf8');
  assert(shipped.startsWith(base));
  const results = {
    append: shipped.slice(base.length),
    menus: [],
    recovery: [],
    city: [],
    reconnect: [],
  };
  for (const { backend, language, id, car, device } of controls) {
    const key = [backend, language, id, car, device].join('-');
    results.menus.push(read(dir, 'menu', key + '.json'));
  }
  for (const backend of backends) {
    for (const test of delayed)
      results.reconnect.push(read(dir, 'reconnect', backend + '-' + test + '.json'));
    results.recovery.push(read(dir, 'menu', backend + '-storage.json'));
    const prefix = backend === 'webgpu' ? 'gpu' : 'gl';
    const exams = [];
    for (const group of ['license', 'license-quota'])
      for (const language of ['ko', 'en'])
        exams.push(read(dir, group, prefix + '-' + language + '.json'));
    results.city.push({
      cold: initialLoad(dir, backend),
      credits: read(dir, 'credits', backend + '.json'),
      backup: read(dir, 'backups', backend + '.json'),
      mouse: read(dir, 'license-mouse', prefix + '.json'),
      exams,
    });
  }
  return results;
}

function distribution(append) {
  const { files } = manifest;
  const old = packed('docs/metrics/1.39.0-release-views.json.gz').after.manifest;
  assert.equal(old.zip, '784954ef387bd531e82b9e02f59ba2ce86d2b0a565575234f6eba64dbd515ec1');
  assert.equal(manifest.bytes - old.bytes, 610113);
  assert.equal(manifest.static - old.static, 765714);
  for (const [name, entry] of Object.entries(old.files)) {
    if (/^(circuits|licenses|audio|fonts)\//.test(name)) assert.deepEqual(files[name], entry);
  }
  assert(manifest.bytes <= 50000000 && manifest.static <= 20 * 1024 * 1024);
  assert.equal(Object.keys(files).length, 49);
  assert.equal(
    Object.values(files).reduce((s, f) => s + f.bytes, 0),
    manifest.static,
  );
  assert.equal(assets.assets.length, 139);
  assert.equal(assets.assets.filter((a) => a.download).length, 8);
  for (const row of assets.assets) assert(row.author && row.sourceUrl && row.license);
  for (const notice of assets.software) assert(files[notice.notice]);
  for (const path of ['assets-manifest.json', 'LICENSE'])
    assert.equal(files[path].sha256, file(path));
  assert.equal(
    sha(readFileSync('ASSETS_LICENSE.md', 'utf8') + append),
    files['ASSETS_LICENSE.md'].sha256,
  );
  for (const row of [...assets.assets, ...assets.software]) {
    const target = row.download ?? row.notice;
    if (!target) continue;
    assert(files[target] && append.includes('](' + target + ')'));
    if (row.download) assert.equal(files[target].sha256, file(row.path));
  }
  for (const [path, entry] of Object.entries(files)) {
    assert(!/^(dev|tests?|node_modules)\/|\.map$|\bmcp\b/.test(path));
    if (!path.startsWith('circuits/')) continue;
    assert.equal(file('public', path), entry.sha256);
    assert(
      assets.assets.some((a) => a.path === 'public/' + path),
      path,
    );
  }
  assert.equal(Object.keys(catalog).length, 15);
  let bytes = 0;
  for (const { file: name, sha256 } of Object.values(catalog)) {
    const path = 'circuits/ghosts/' + name;
    assert.equal(files[path].sha256, sha256);
    bytes += files[path].bytes;
    const asset = assets.assets.find((v) => v.path === 'public/' + path);
    assert(asset.lazy && asset.license.includes('MIT (simulation output)'));
    assert(
      asset.author.includes('OpenStreetMap contributors') && asset.author.includes('LVermGeoRP'),
    );
    assert(asset.license.includes('ODbL-1.0') && asset.license.includes('dl-de/by-2-0'));
  }
  assert.equal(bytes, 468622);
  assert.equal(files['circuits/legends.webp'].bytes, 187804);
}

function city({ cold, credits, backup, exams, mouse }, backend) {
  served(cold);
  assert.equal(cold.backend.toLowerCase(), backend);
  assert(!cold.isolated && cold.wireBytes > 0 && cold.wireBytes <= 20000000);
  assert(cold.timingBytes > 0 && cold.timingBytes <= 20000000);
  assert(cold.assets.every((a) => a.status === 200 && a.bytes > 0));
  assert.deepEqual(cold.assets.map((a) => a.path).sort(), Object.keys(cold.candidate.files).sort());
  assert.equal(
    cold.assets.reduce((s, a) => s + a.bytes, 0),
    cold.wireBytes,
  );
  assert(!Object.keys(cold.candidate.files).some((k) => k.startsWith('circuits/')));
  served(
    credits,
    assets.software.map((s) => s.notice),
  );
  assert.equal(credits.backend, backend);
  assert.equal(credits.version, manifest.version);
  assert.equal(credits.assets, assets.assets.length);
  assert.deepEqual(credits.downloads, ['map', 'markdown', 'manifest', 'all notices']);
  assert.deepEqual(credits.notices, ['Figtree', ...assets.software.map((s) => s.name)]);
  served(backup);
  assert.equal(backup.backend, backend);
  assert.deepEqual(backup.garage, ['ff_compact', 'rr_classic']);
  assert.equal(backup.wallet, 7);
  assert.equal(backup.completed, 13);
  assert.equal(backup.totalStars, 45);
  assert.equal(backup.invalidRejected, 5);
  assert.deepEqual(backup.protected, [
    'quota',
    'other tab',
    'corrupt local save',
    'device settings',
  ]);
  assert.equal(exams.length, 4);
  for (const [i, e] of exams.entries()) {
    served(e);
    assert.equal(e.fallback, backend === 'webgl2');
    assert(e.full);
    assert.equal(e.quota, i >= 2);
    assert.equal(e.en, i % 2 === 1);
    assert(e.peak > 0 && e.peak <= 100);
    if (e.quota) assert.equal(e.progression, null);
    else {
      assert.equal(e.firstFare, 3422);
      assert.equal(e.progression.license, 'issued');
      assert.equal(e.progression.completedCalls, 1);
      assert.equal(e.progression.wallet, 114);
      assert.deepEqual(e.progression, exams[0].progression);
    }
  }
  served(mouse);
  assert.equal(mouse.backend.toLowerCase(), backend);
  assert(mouse.peak > 0 && mouse.peak <= 100);
  assert.equal(mouse.skills, 100);
  assert.equal(mouse.road, 100);
  assert.equal(mouse.trip, 3636);
  assert.equal(mouse.payout, 147);
}

function frames(actual, prior) {
  assert.equal(actual.frames, prior.frames);
  assert(actual.calls > 0 && actual.calls <= 100);
}

function saveNotice(message) {
  // The live lap clock and delta keep running until IndexedDB settles.
  const [lap, clock, label, best, s1, s2, s3, delta, ...notice] = message.split('\n');
  assert.match(clock, /^\d+:\d\d\.\d{3}$/);
  assert.match(delta, /^Δ [+-]\d+\.\d{3}$/);
  return [lap, label, best, s1, s2, s3, ...notice];
}

function check(r) {
  distribution(r.append);
  assert.equal(r.city.length, 2);
  assert.equal(r.menus.length, 12);
  assert.equal(r.recovery.length, 2);
  assert.equal(r.reconnect.length, 12);
  for (const [i, state] of r.reconnect.entries()) {
    const test = delayed[i % delayed.length];
    assert.equal(state.test, test);
    assert.equal(state.backend, backends[Math.floor(i / delayed.length)]);
    served(state, [state.name, 'circuits/gp.json', 'circuits/ghosts/gp-gt2.bin']);
    assert.equal(state.target, 'Game AI · 2:15.469');
    assert(state.refused > 0 && state.refused === state.failures.length);
    assert(state.failures.every((f) => f === 'net::ERR_INTERNET_DISCONNECTED'));
    const menu = test === 'menu' || test === 'stylesheet';
    assert.deepEqual(state.alerts, menu ? ['Could not load circuit menu.'] : []);
    if (test === 'reference') assert.equal(state.retry, 'running session');
    else if (test === 'course') assert.equal(state.retry, 'same menu');
    else if (test === 'body') assert(['same menu', 'reload'].includes(state.retry));
    else assert.equal(state.retry, 'reload');
  }
  assert.equal(new Set(r.reconnect.map((s) => s.name)).size, 6);
  for (const [i, m] of r.menus.entries()) {
    const old = controls[i];
    served(m, ['circuits/' + m.id + '.json', 'circuits/ghosts/' + m.id + '-' + m.car + '.bin']);
    for (const k of [
      'backend',
      'language',
      'licensed',
      'id',
      'car',
      'device',
      'practice',
      'section',
      'sectionInput',
      'key',
      'ticks',
      'input',
      'poses',
      'stored',
      'ref',
      'award',
      'requests',
    ])
      assert.deepEqual(m[k], old[k], k);
    assert.equal(m.drills.length, 2);
    for (const [j, run] of m.drills.entries()) {
      frames(run, old.drills[j]);
      assert.equal(run.time, old.drills[j].time);
    }
    frames(m.stats, old.stats);
  }
  for (const [i, backend] of backends.entries()) {
    city(r.city[i], backend);
    const s = r.recovery[i],
      old = failures[i];
    served(s, ['circuits/gp.json', 'circuits/ghosts/gp-evo.bin']);
    assert.equal(s.backend, backend);
    assert.equal(s.ai, old.ai);
    frames(s.first, old.first);
    assert.deepEqual(s.original, old.original);
    assert.deepEqual(s.retained, old.retained);
    assert.deepEqual(s.recovery, old.recovery);
    assert.equal(s.recovery.length, 4);
    assert.equal(s.quotaResults.length, 3);
    for (const [j, result] of s.quotaResults.entries()) {
      const prior = old.quotaResults[j];
      frames(result.stats, prior.stats);
      for (const k of ['mode', 'label', 'restored']) assert.equal(result[k], prior[k]);
      assert.deepEqual(saveNotice(result.notice), saveNotice(prior.notice));
    }
  }
  console.log({
    menus: r.menus.length,
    recovery: r.recovery.length,
    reconnected: r.reconnect.length,
    cold: r.city.map((v) => v.cold.wireBytes),
    assets: assets.assets.length,
  });
}
evidence(argv[2], 'interface', capture, check);
