// Check the actual static responses, including unlinked notices and lazy media.
// A successful index request alone does not verify a published build.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
const { fetch, AbortSignal } = globalThis;
const root = resolve(process.env.REDLINE_BUILD_DIR ?? 'dist');
const site = new URL(process.env.REDLINE_URL ?? 'https://saehwanpark.github.io/redline-fare/');
if (!site.pathname.endsWith('/')) site.pathname += '/';
const files = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((file) => file.isFile())
  .map((file) => relative(root, join(file.parentPath, file.name)).split(sep).join('/'))
  .sort();
assert(files.includes('index.html') && files.includes('assets-manifest.json'));
const checks = [];
async function compare(file, resource = file) {
  const url = new URL(resource, site);
  const response = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(30_000) });
  assert.equal(response.status, 200, url.href);
  const published = Buffer.from(await response.arrayBuffer());
  const local = readFileSync(join(root, file));
  assert(published.equals(local), 'Published content differs from ' + file + ' at ' + url.href);
  checks.push({
    url: url.href,
    bytes: local.length,
    sha256: createHash('sha256').update(local).digest('hex'),
  });
}
await compare('index.html', '');
for (const file of files) await compare(file);
mkdirSync('artifacts/browser', { recursive: true });
writeFileSync(
  'artifacts/browser/published.json',
  JSON.stringify({ site: site.href, files: files.length, checks }, null, 2) + '\n',
);
console.log(site.href, files.length, 'files and root URL match');
