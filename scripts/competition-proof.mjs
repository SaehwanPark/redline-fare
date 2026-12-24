import assert from 'node:assert/strict';
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { read, file, sha } from './art-camera-views.mjs';
import { packed, save } from './art-water-strikes.mjs';

export const archive = 'docs/data/competition/release';
export const chrome = '159.0.8154.113';
export const backends = ['webgpu', 'webgl2'];
export const revision = 'b5b31c973effadbfbfd88cce94780583e9650c22';
export const zip = '7e62d5cd903e564c699e54ff0d9cb4ffd20a35a36a987ff67374aa172b04be83';

export function frozen(m) {
  assert.equal(m.revision, revision);
  assert.equal(m.zip, zip);
  assert.equal(m.version, '1.47.1');
  assert.equal(
    sha(JSON.stringify(m)),
    '655ab16b549dce8722e2cecca104d301e4ba4403428dbf5dc4e05ac1e91353a6',
  );
  assert.equal(Object.keys(m.files).length, 73);
  assert.equal(
    Object.values(m.files).reduce((sum, f) => sum + f.bytes, 0),
    m.static,
  );
  assert(m.bytes <= 50000000 && m.static <= 20000000);
}

export function directory(path, manifest) {
  const files = readdirSync(path, { recursive: true, withFileTypes: true });
  const expected = Object.keys(manifest.files).sort();
  const paths = [];
  for (const f of files) {
    assert(!f.isSymbolicLink());
    if (!f.isFile()) continue;
    const name = join(f.parentPath, f.name);
    paths.push(name);
  }
  assert.deepEqual(paths.sort(), expected.map((p) => join(path, p)).sort());
  for (const name of expected) assert.equal(file(path, name), manifest.files[name].sha256, name);
}

export function verifySite(dir) {
  const m = read(dir, 'candidate.json');
  frozen(m);
  assert.equal(file(dir, 'sample.zip'), m.zip);
  directory(join(dir, 'site'), m);
  return m;
}

// Compare every observed response to the pinned file, including range and
// cache entries. Tests of deliberate failures record their own state separately.
export function served(c, m, required = []) {
  for (const k of ['zip', 'version', 'revision']) assert.equal(c[k], m[k]);
  const paths = Object.keys(c.files);
  assert(paths.some((p) => /^assets\/index-.*\.js$/.test(p)));
  assert(paths.some((p) => p.includes('vendor-rapier')));
  for (const p of ['index.html', ...required, ...c.cached]) assert(paths.includes(p), p);
  for (const [p, hash] of Object.entries(c.files)) assert.equal(hash, m.files[p].sha256, p);
  for (const range of c.ranges) {
    const match = /^(.+\.ogg) bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
    assert(match && paths.includes(match[1]));
    assert.equal(Number(match[4]), m.files[match[1]].bytes);
    assert(Number(match[2]) <= Number(match[3]) && Number(match[3]) < Number(match[4]));
  }
}

export function verified(row, manifest, required = []) {
  assert.equal(row.chrome ?? row.browser, chrome);
  assert.deepEqual(row.errors, []);
  served(row.candidate, manifest, required);
  for (const name of row.discarded ?? [])
    assert(row.candidate.ranges.some((range) => range.startsWith(name + ' ')));
}

// Rechecking local measurements never overwrites the repository's reference
// unless --archive was explicitly requested. Validate before saving.
export function evidence(name, collect, check) {
  const dir = argv[2];
  const dest = dir && !argv.includes('--archive') ? join(dir, 'checked') : archive;
  const path = join(dest, name + '.json.gz');
  const data = dir ? { manifest: verifySite(dir), results: collect(dir) } : packed(path);
  frozen(data.manifest);
  check(data.results, data.manifest);
  if (dir) {
    mkdirSync(dest, { recursive: true });
    save(path, data);
  }
  return data.results;
}
