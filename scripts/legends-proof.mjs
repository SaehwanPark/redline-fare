import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { read, file } from './art-camera-views.mjs';
import { packed, save } from './art-water-strikes.mjs';

export const archive = 'docs/data/legends/release';
export const legends = ['gt2', 'gt3', 'idr', 'one', 'evo'];
export const roads = [
  'ff_compact',
  'ff_exec',
  'fr_coupe',
  'fr_grand',
  'awd_hatch',
  'awd_rally',
  'rr_targa',
  'rr_classic',
];
export const courses = ['gp', 'north', 'south'];
export const inputs = ['analog', 'keyboard', 'mouse'];
export const backends = ['webgpu', 'webgl2'];
export const chrome = '159.0.8154.113';
export const { manifest } = packed(join(archive, 'stills.json.gz'));
export const catalog = read('src/data/generated/legend-references.json');
assert.equal(manifest.revision, '3de8b73270ac6c829c297d099bf95e2cb2452102');
assert.equal(manifest.zip, 'fa3c434951441bda55ec77065f1bcdadcdd6026ac01c7bb6b38532b760574534');
assert.equal(manifest.version, '1.40.1');

// Do not combine a matching game version with any other archive or response.
export function site(dir) {
  assert.deepEqual(read(dir, 'candidate.json'), manifest);
  assert.equal(file(dir, 'sample.zip'), manifest.zip);
  for (const [path, entry] of Object.entries(manifest.files))
    assert.equal(file(dir, 'site', path), entry.sha256);
}

export function served(row, expected = []) {
  const { candidate: c, errors = [], discarded = [] } = row;
  assert.equal(row.chrome ?? row.browser, chrome);
  assert.deepEqual(errors, []);
  for (const k of ['zip', 'version', 'revision']) assert.equal(c[k], manifest[k]);
  const paths = Object.keys(c.files);
  assert(paths.some((p) => /^assets\/index-.*\.js$/.test(p)));
  assert(paths.some((p) => p.includes('vendor-rapier')));
  for (const p of ['index.html', ...expected, ...c.cached]) assert(paths.includes(p), p);
  for (const [p, hash] of Object.entries(c.files)) assert.equal(hash, manifest.files[p].sha256, p);
  for (const range of c.ranges) {
    const m = /^(.+\.ogg) bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
    assert(m && paths.includes(m[1]));
    assert.equal(Number(m[4]), manifest.files[m[1]].bytes);
    assert(Number(m[2]) <= Number(m[3]) && Number(m[3]) < Number(m[4]));
  }
  for (const p of discarded) assert(c.ranges.some((range) => range.startsWith(p + ' ')));
}

// Keep fresh captures next to their raw inputs. A local re-run should
// never replace the reference for future comparisons by default.
export function output(dir) {
  return dir && !argv.includes('--archive') ? join(dir, 'checked') : archive;
}

export function evidence(dir, basename, collect, check) {
  const path = join(output(dir), basename + '.json.gz');
  if (dir) site(dir);
  const data = dir ? { zip: manifest.zip, results: collect(dir) } : packed(path);
  assert.equal(data.zip, manifest.zip);
  check(data.results);
  if (dir) {
    mkdirSync(output(dir), { recursive: true });
    save(path, data);
  }
  return data.results;
}
