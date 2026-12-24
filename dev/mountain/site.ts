import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Manifest } from '../art/served';
import { productionSite } from '../browser/production';

export const folder = resolve(process.env.REDLINE_CANDIDATE ?? 'artifacts/mountain/50');
export const build = join(folder, 'site');
export const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
export const viewport = { width: 1440, height: 900 };

// art:candidate extracts the single release ZIP, compares it with dist and
// records the source revision. Verify its manifest again on each new run.
export function verifiedSite() {
  const manifest: Manifest & { bytes: number; static: number } = JSON.parse(
    readFileSync(join(folder, 'candidate.json'), 'utf8'),
  );
  const archive = readFileSync(join(folder, 'sample.zip'));
  assert.equal(hash(archive), manifest.zip);
  assert.equal(archive.byteLength, manifest.bytes);
  assert(archive.byteLength <= 50_000_000);
  let total = 0;
  for (const [name, entry] of Object.entries(manifest.files)) {
    const file = readFileSync(join(build, name));
    assert.equal(file.byteLength, entry.bytes, name);
    assert.equal(hash(file), entry.sha256, name);
    total += entry.bytes;
  }
  assert.equal(total, manifest.static);
  assert(total <= 20 * 1024 * 1024);
  for (const file of [
    'circuits/haruna.json',
    'licenses/haruna.json',
    'circuits/gp.json',
    'ASSETS_LICENSE.md',
  ]) {
    assert(manifest.files[file], file);
  }
  assert.equal(
    manifest.files['licenses/haruna.json']!.sha256,
    manifest.files['circuits/haruna.json']!.sha256,
  );
  assert(!process.env.REDLINE_URL, 'The candidate must run on the local site');
  process.env.REDLINE_CANDIDATE = folder;
  process.env.REDLINE_BUILD_DIR = build;
  return { manifest, serve: () => productionSite() };
}
export function asset(prefix: string) {
  const files = readdirSync(join(build, 'assets')).filter(
    (f) => f.startsWith(prefix + '-') && f.endsWith('.js'),
  );
  assert.equal(files.length, 1, prefix);
  return 'assets/' + files[0]!;
}
